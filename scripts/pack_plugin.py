#!/usr/bin/env python3
"""DirDeck Plugin Validator, Packager, Offline Test Harness, and Starter Scaffold CLI.

Stdlib-only Python 3 tool matching DirDeck's native PluginPackageInstaller and
PluginManifest validation rules.

Usage:
  pack_plugin.py --init <dir> [--id <id>] [--name <name>] [--template studio|form|instant]
  pack_plugin.py --validate <plugin_dir_or_ddplugin> [...]
  pack_plugin.py --test <plugin_dir> [--fixture <dir>] [--command <id>]
  pack_plugin.py <plugin_dir> [-o <output_file_or_dir>]
"""

from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

from artwork import validate_svg

SUPPORTED_SCHEMA_VERSION = 1
MAX_MANIFEST_BYTES = 524_288          # 512 KiB
MAX_ICON_BYTES = 524_288              # 512 KiB
MAX_LOCALE_BYTES = 262_144            # 256 KiB
MAX_TOTAL_EXTRACTED_BYTES = 33_554_432  # 32 MiB
MAX_ENTRY_COUNT = 500
MAX_COMMANDS = 32
MAX_PREVIEW_PROVIDERS = 8
MAX_PREVIEW_EXTENSIONS = 32
MAX_MARKER_ITEMS = 16
MAX_SELECTION_LIMIT = 1000
MIN_TIMEOUT_SECONDS = 5
MAX_TIMEOUT_SECONDS = 300

PLUGIN_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$")
COMMAND_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
SEMVER_RE = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")
DOMAIN_LABEL_RE = re.compile(r"^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$")

ALLOWED_CATEGORIES = frozenset({"media", "text", "files", "dev", "utility"})
ALLOWED_PERMISSIONS = frozenset({
    "files.read",
    "files.write",
    "files.organize",
    "files.modify",
    "workspace.pick",
    "image.read",
    "canvas.render",
    "hash",
    "clipboard.read",
    "clipboard.write",
    "storage",
    "secrets",
    "network",
})
ALLOWED_TARGETS = frozenset({"files", "directories", "any"})
ALLOWED_PRESENTATIONS = frozenset({"instant", "form", "studio"})
ALLOWED_FIELD_KINDS = frozenset({
    "segmented",
    "select",
    "slider",
    "toggle",
    "text",
    "multiline",
    "number",
    "colorSwatch",
    "colorPicker",
    "stepper",
    "note",
    "button",
    "password",
    "chips",
    "pathPicker",
    "endpoint",
})

MACHO_MAGICS = frozenset({
    b"\xfe\xed\xfa\xce",  # MH_MAGIC (32-bit big-endian)
    b"\xce\xfa\xed\xfe",  # MH_CIGAM (32-bit little-endian)
    b"\xfe\xed\xfa\xcf",  # MH_MAGIC_64 (64-bit big-endian)
    b"\xcf\xfa\xed\xfe",  # MH_CIGAM_64 (64-bit little-endian)
    b"\xca\xfe\xba\xbe",  # FAT_MAGIC (32-bit big-endian)
    b"\xbe\xba\xfe\xca",  # FAT_CIGAM (32-bit little-endian)
    b"\xca\xfe\xba\xbf",  # FAT_MAGIC_64 (64-bit big-endian)
    b"\xbf\xba\xfe\xca",  # FAT_CIGAM_64 (64-bit little-endian)
})

IGNORED_PACK_FILES = frozenset({".DS_Store", "README.md", "preview.png"})
IGNORED_PACK_DIRS = frozenset({"__MACOSX", "tests"})


class PluginValidationError(Exception):
    """Raised when a plugin directory, archive, or manifest fails validation."""

    def __init__(self, errors: list[str]) -> None:
        self.errors = list(errors)
        super().__init__("\n".join(f"- {e}" for e in self.errors))


@dataclass(frozen=True)
class ValidationReport:
    plugin_id: str
    version: str
    name: str
    command_count: int
    file_count: int
    total_bytes: int
    permissions: tuple[str, ...]


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_strict_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def is_macho_header(prefix: bytes) -> bool:
    return len(prefix) >= 4 and prefix[:4] in MACHO_MAGICS


def is_valid_image_header(header: bytes) -> bool:
    if len(header) >= 4 and header[:4] == b"\x89PNG":
        return True
    if len(header) >= 3 and header[:3] == b"\xff\xd8\xff":
        return True
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return True
    return False


def validate_relative_path(raw_path: str, label: str = "path") -> list[str]:
    errors: list[str] = []
    if not isinstance(raw_path, str) or not raw_path:
        return [f"{label}: path must be a non-empty string"]
    if len(raw_path.encode("utf-8")) > 1024:
        errors.append(f"{label} ({raw_path!r}): path exceeds 1024 UTF-8 bytes")
    if "\x00" in raw_path:
        errors.append(f"{label} ({raw_path!r}): contains NUL byte")
    if raw_path.startswith("/") or raw_path.startswith("\\"):
        errors.append(f"{label} ({raw_path!r}): absolute path is forbidden")
    if "\\" in raw_path:
        errors.append(f"{label} ({raw_path!r}): backslash is forbidden")
    if ":" in raw_path:
        errors.append(f"{label} ({raw_path!r}): colon is forbidden")
    parts = raw_path.split("/")
    for part in parts:
        if part == "":
            errors.append(f"{label} ({raw_path!r}): empty path segment is forbidden")
            break
        if part == ".":
            errors.append(f"{label} ({raw_path!r}): '.' path segment is forbidden")
            break
        if part == "..":
            errors.append(f"{label} ({raw_path!r}): path traversal ('..') is forbidden")
            break
    return errors


def is_valid_allowed_domain(domain: str) -> bool:
    if not isinstance(domain, str):
        return False
    stripped = domain.strip()
    if not stripped or stripped != domain or len(stripped.encode("utf-8")) > 253:
        return False
    cleaned = stripped.lower()
    if any(ch.isspace() for ch in cleaned) or "\x00" in cleaned:
        return False
    if any(tok in cleaned for tok in ("://", "/", ":", "@", "?", "#")):
        return False
    if (
        cleaned in ("*", "*.*", "localhost")
        or cleaned.endswith(".localhost")
        or cleaned.endswith(".local")
    ):
        return False

    host = cleaned
    if host.startswith("*."):
        host = host[2:]
        if "*" in host:
            return False
    elif "*" in host:
        return False

    if not host or "." not in host:
        return False

    # Reject IPv4 or IPv6 literals.
    try:
        ipaddress.ip_address(host.strip("[]"))
        return False
    except ValueError:
        pass

    labels = host.split(".")
    if len(labels) < 2:
        return False
    for label in labels:
        if not DOMAIN_LABEL_RE.match(label):
            return False
    if labels[-1].isdigit():
        return False
    return True


def _validate_localized_map(value: Any, field_name: str, errors: list[str]) -> None:
    if value is None:
        return
    if not isinstance(value, dict):
        errors.append(f"manifest.{field_name} must be an object mapping locale codes to strings")
        return
    for locale_key, localized_text in value.items():
        if not isinstance(locale_key, str) or not locale_key.strip():
            errors.append(f"manifest.{field_name} contains an empty locale key")
        if not isinstance(localized_text, str) or not localized_text.strip():
            errors.append(f"manifest.{field_name}[{locale_key!r}] must be a non-empty string")


def _validate_form_schema(schema: Any, field_path: str, errors: list[str]) -> None:
    if schema is None:
        return
    if not isinstance(schema, dict):
        errors.append(f"{field_path} must be an object or null")
        return
    sections = schema.get("sections")
    if not isinstance(sections, list):
        errors.append(f"{field_path}.sections must be an array")
        return

    seen_field_ids: set[str] = set()
    for si, section in enumerate(sections):
        sec_path = f"{field_path}.sections[{si}]"
        if not isinstance(section, dict):
            errors.append(f"{sec_path} must be an object")
            continue
        sec_id = section.get("id")
        if not isinstance(sec_id, str) or not sec_id.strip():
            errors.append(f"{sec_path}.id must be a non-empty string")
        fields = section.get("fields")
        if not isinstance(fields, list):
            errors.append(f"{sec_path}.fields must be an array")
            continue
        for fi, field in enumerate(fields):
            f_path = f"{sec_path}.fields[{fi}]"
            if not isinstance(field, dict):
                errors.append(f"{f_path} must be an object")
                continue
            fid = field.get("id")
            if not isinstance(fid, str) or not fid.strip():
                errors.append(f"{f_path}.id must be a non-empty string")
            elif fid in seen_field_ids:
                errors.append(f"{f_path}.id ({fid!r}) duplicates an earlier field id")
            else:
                seen_field_ids.add(fid)
            kind = field.get("kind")
            if kind not in ALLOWED_FIELD_KINDS:
                errors.append(f"{f_path}.kind ({kind!r}) is not a supported field kind")
            label = field.get("label")
            if not isinstance(label, str) or not label.strip():
                errors.append(f"{f_path}.label must be a non-empty string")


def validate_manifest_dict(manifest: Any) -> list[str]:
    """Validate a parsed manifest.json dictionary against schemaVersion 1."""
    errors: list[str] = []
    if not isinstance(manifest, dict):
        return ["manifest.json root must be a JSON object"]

    schema_version = manifest.get("schemaVersion")
    if not _is_strict_int(schema_version) or schema_version != SUPPORTED_SCHEMA_VERSION:
        errors.append(f"manifest.schemaVersion must be integer {SUPPORTED_SCHEMA_VERSION}")

    plugin_id = manifest.get("id")
    if not isinstance(plugin_id, str) or not PLUGIN_ID_RE.match(plugin_id):
        errors.append(
            "manifest.id must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$"
        )

    name = manifest.get("name")
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 100:
        errors.append("manifest.name must be a non-empty string (<= 100 chars)")
    _validate_localized_map(manifest.get("localizedName"), "localizedName", errors)

    version = manifest.get("version")
    if not isinstance(version, str) or not SEMVER_RE.match(version):
        errors.append("manifest.version must be valid SemVer (major.minor.patch)")

    author = manifest.get("author", "")
    if author is not None and (not isinstance(author, str) or len(author.strip()) > 100):
        errors.append("manifest.author must be a string (<= 100 chars)")

    summary = manifest.get("summary")
    if not isinstance(summary, str) or not summary.strip() or len(summary.strip()) > 240:
        errors.append("manifest.summary must be a non-empty string (<= 240 chars)")
    _validate_localized_map(manifest.get("localizedSummary"), "localizedSummary", errors)

    category = manifest.get("category", "utility")
    if category not in ALLOWED_CATEGORIES:
        errors.append(f"manifest.category must be one of {sorted(ALLOWED_CATEGORIES)}")

    icon = manifest.get("icon", "puzzlepiece.extension")
    if not isinstance(icon, str) or not icon.strip():
        errors.append("manifest.icon must be a non-empty SF Symbol name string")

    icon_file = manifest.get("iconFile")
    if icon_file is not None:
        if not isinstance(icon_file, str) or not icon_file.strip():
            errors.append("manifest.iconFile must be null or a non-empty relative path string")
        else:
            errors.extend(validate_relative_path(icon_file, "manifest.iconFile"))

    menu_icon_file = manifest.get("menuIconFile")
    if menu_icon_file is not None:
        if not isinstance(menu_icon_file, str) or not menu_icon_file.strip():
            errors.append("manifest.menuIconFile must be null or a non-empty relative .svg path")
        else:
            errors.extend(validate_relative_path(menu_icon_file, "manifest.menuIconFile"))
            if not menu_icon_file.lower().endswith(".svg"):
                errors.append("manifest.menuIconFile must point to a .svg file")

    entry = manifest.get("entry", "main.js")
    if not isinstance(entry, str) or not entry.strip():
        errors.append("manifest.entry must be a non-empty relative path to a .js file")
    else:
        errors.extend(validate_relative_path(entry, "manifest.entry"))
        if not entry.lower().endswith(".js"):
            errors.append("manifest.entry must point to a .js file")

    permissions = manifest.get("permissions", [])
    permission_set: set[str] = set()
    if not isinstance(permissions, list):
        errors.append("manifest.permissions must be an array of permission strings")
    else:
        for perm in permissions:
            if not isinstance(perm, str) or perm not in ALLOWED_PERMISSIONS:
                errors.append(f"manifest.permissions contains unsupported permission {perm!r}")
            elif perm in permission_set:
                errors.append(f"manifest.permissions contains duplicate permission {perm!r}")
            else:
                permission_set.add(perm)

    network_policy = manifest.get("networkPolicy")
    allows_user_endpoint = False
    if network_policy is not None:
        if not isinstance(network_policy, dict):
            errors.append("manifest.networkPolicy must be an object or null")
        else:
            for flag_key in ("allowUserConfiguredEndpoint", "allowUserLoopback"):
                flag_val = network_policy.get(flag_key, False)
                if not isinstance(flag_val, bool):
                    errors.append(f"manifest.networkPolicy.{flag_key} must be a boolean")
                elif flag_val:
                    allows_user_endpoint = True

    allowed_domains = manifest.get("allowedDomains", [])
    if not isinstance(allowed_domains, list):
        errors.append("manifest.allowedDomains must be an array of HTTPS hostnames")
    else:
        for dom in allowed_domains:
            if not is_valid_allowed_domain(dom):
                errors.append(
                    f"manifest.allowedDomains entry {dom!r} is invalid "
                    "(must be a valid HTTPS hostname or *.domain.tld; no IPs, localhost, schemes, or '*')"
                )
        if "network" in permission_set and len(allowed_domains) == 0 and not allows_user_endpoint:
            errors.append(
                "manifest.allowedDomains must be non-empty when 'network' permission is requested without networkPolicy"
            )

    timeout_seconds = manifest.get("timeoutSeconds")
    if timeout_seconds is not None:
        if not _is_strict_int(timeout_seconds) or not (
            MIN_TIMEOUT_SECONDS <= timeout_seconds <= MAX_TIMEOUT_SECONDS
        ):
            errors.append(
                f"manifest.timeoutSeconds must be an integer between {MIN_TIMEOUT_SECONDS} and {MAX_TIMEOUT_SECONDS}"
            )

    _validate_form_schema(manifest.get("settingsSchema"), "manifest.settingsSchema", errors)

    contributions = manifest.get("contributions")
    previews: list[Any] = []
    if contributions is not None:
        if not isinstance(contributions, dict):
            errors.append("manifest.contributions must be an object or null")
        else:
            raw_previews = contributions.get("previews", [])
            if raw_previews is not None:
                if not isinstance(raw_previews, list):
                    errors.append("manifest.contributions.previews must be an array")
                else:
                    previews = raw_previews
                    if len(previews) > MAX_PREVIEW_PROVIDERS:
                        errors.append(f"manifest.contributions.previews exceeds {MAX_PREVIEW_PROVIDERS} entries")
                    if previews and "files.read" not in permission_set:
                        errors.append("manifest.contributions.previews requires 'files.read' permission")
                    seen_preview_ids: set[str] = set()
                    for pi, prov in enumerate(previews):
                        pprefix = f"manifest.contributions.previews[{pi}]"
                        if not isinstance(prov, dict):
                            errors.append(f"{pprefix} must be an object")
                            continue
                        pid = prov.get("id")
                        if not isinstance(pid, str) or not COMMAND_ID_RE.match(pid):
                            errors.append(f"{pprefix}.id must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{{0,63}}$")
                        elif pid in seen_preview_ids:
                            errors.append(f"{pprefix}.id ({pid!r}) duplicates another preview provider id")
                        else:
                            seen_preview_ids.add(pid)
                        pexts = prov.get("extensions")
                        if (
                            not isinstance(pexts, list)
                            or not (1 <= len(pexts) <= MAX_PREVIEW_EXTENSIONS)
                            or not all(
                                isinstance(e, str) and e.strip() and "/" not in e and "\\" not in e for e in pexts
                            )
                        ):
                            errors.append(
                                f"{pprefix}.extensions must contain 1..{MAX_PREVIEW_EXTENSIONS} extension strings"
                            )
                        prio = prov.get("priority", 0)
                        if not _is_strict_int(prio) or not (-100 <= prio <= 100):
                            errors.append(f"{pprefix}.priority must be an integer between -100 and 100")
                        max_mb = prov.get("maxFileMb", 32)
                        if not _is_strict_int(max_mb) or not (1 <= max_mb <= 64):
                            errors.append(f"{pprefix}.maxFileMb must be an integer between 1 and 64")

    commands = manifest.get("commands", [])
    if not isinstance(commands, list) or len(commands) > MAX_COMMANDS or (len(commands) == 0 and len(previews) == 0):
        errors.append(
            f"manifest.commands must contain between 1 and {MAX_COMMANDS} commands (or declare contributions.previews)"
        )
    else:
        seen_cmd_ids: set[str] = set()
        for ci, cmd in enumerate(commands):
            prefix = f"manifest.commands[{ci}]"
            if not isinstance(cmd, dict):
                errors.append(f"{prefix} must be an object")
                continue

            cid = cmd.get("id")
            if not isinstance(cid, str) or not COMMAND_ID_RE.match(cid):
                errors.append(f"{prefix}.id must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{{0,63}}$")
            elif cid in seen_cmd_ids:
                errors.append(f"{prefix}.id ({cid!r}) duplicates another command id")
            else:
                seen_cmd_ids.add(cid)

            group = cmd.get("group")
            if group is not None and (not isinstance(group, str) or not COMMAND_ID_RE.match(group)):
                errors.append(f"{prefix}.group must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{{0,63}}$ or be null")

            title = cmd.get("title")
            if not isinstance(title, str) or not title.strip() or len(title.strip()) > 100:
                errors.append(f"{prefix}.title must be a non-empty string (<= 100 chars)")
            _validate_localized_map(cmd.get("localizedTitle"), f"commands[{ci}].localizedTitle", errors)

            subtitle = cmd.get("subtitle")
            if subtitle is not None and (not isinstance(subtitle, str) or len(subtitle) > 200):
                errors.append(f"{prefix}.subtitle must be a string (<= 200 chars) or null")
            _validate_localized_map(cmd.get("localizedSubtitle"), f"commands[{ci}].localizedSubtitle", errors)

            cicon = cmd.get("icon", "puzzlepiece.extension")
            if not isinstance(cicon, str) or not cicon.strip():
                errors.append(f"{prefix}.icon must be a non-empty SF Symbol name string")

            cicon_file = cmd.get("iconFile")
            if cicon_file is not None:
                if not isinstance(cicon_file, str) or not cicon_file.strip():
                    errors.append(f"{prefix}.iconFile must be null or a non-empty relative .svg path")
                else:
                    errors.extend(validate_relative_path(cicon_file, f"{prefix}.iconFile"))
                    if not cicon_file.lower().endswith(".svg"):
                        errors.append(f"{prefix}.iconFile must point to a .svg file")

            accepts_drop = cmd.get("acceptsDroppedFiles", False)
            if not isinstance(accepts_drop, bool):
                errors.append(f"{prefix}.acceptsDroppedFiles must be a boolean")

            pres = cmd.get("presentation", "form")
            if pres not in ALLOWED_PRESENTATIONS:
                errors.append(f"{prefix}.presentation must be one of {sorted(ALLOWED_PRESENTATIONS)}")

            wsize = cmd.get("windowSize")
            if wsize is not None:
                if not isinstance(wsize, dict):
                    errors.append(f"{prefix}.windowSize must be an object or null")
                else:
                    w = wsize.get("width")
                    h = wsize.get("height")
                    if not _is_strict_number(w) or w <= 0 or not _is_strict_number(h) or h <= 0:
                        errors.append(f"{prefix}.windowSize width and height must be positive numbers")

            match = cmd.get("match", {})
            if not isinstance(match, dict):
                errors.append(f"{prefix}.match must be an object")
                continue

            target = match.get("target", "files")
            if target not in ALLOWED_TARGETS:
                errors.append(f"{prefix}.match.target must be one of {sorted(ALLOWED_TARGETS)}")

            any_file = match.get("anyFile", False)
            if not isinstance(any_file, bool):
                errors.append(f"{prefix}.match.anyFile must be a boolean")

            exts = match.get("extensions", [])
            if not isinstance(exts, list) or not all(
                isinstance(e, str) and e.strip() and "/" not in e and "\\" not in e for e in exts
            ):
                errors.append(f"{prefix}.match.extensions must be an array of extension strings")

            fnames = match.get("fileNames", [])
            if not isinstance(fnames, list) or not all(
                isinstance(n, str) and n.strip() for n in fnames
            ):
                errors.append(f"{prefix}.match.fileNames must be an array of filename strings")

            for mkey in ("markerFiles", "markerDirectories"):
                mvals = match.get(mkey, [])
                if not isinstance(mvals, list) or len(mvals) > MAX_MARKER_ITEMS or not all(
                    isinstance(n, str)
                    and n.strip()
                    and "/" not in n
                    and "\\" not in n
                    and ":" not in n
                    and n not in (".", "..")
                    and len(n.encode("utf-8")) <= 255
                    for n in mvals
                ):
                    errors.append(f"{prefix}.match.{mkey} must be an array of <= {MAX_MARKER_ITEMS} simple names")

            min_sel = match.get("minSelection", 1)
            default_max = max(min_sel, 1) if _is_strict_int(min_sel) else 1
            max_sel = match.get("maxSelection", default_max)
            if not _is_strict_int(min_sel) or not (0 <= min_sel <= MAX_SELECTION_LIMIT):
                errors.append(f"{prefix}.match.minSelection must be an integer in 0..{MAX_SELECTION_LIMIT}")
            if not _is_strict_int(max_sel) or not (1 <= max_sel <= MAX_SELECTION_LIMIT):
                errors.append(f"{prefix}.match.maxSelection must be an integer in 1..{MAX_SELECTION_LIMIT}")
            if _is_strict_int(min_sel) and _is_strict_int(max_sel) and max_sel < max(min_sel, 1):
                errors.append(f"{prefix}.match.maxSelection must be >= max(minSelection, 1)")

    return errors


def _validate_locale_bytes(rel_path: str, raw_bytes: bytes, errors: list[str]) -> None:
    if len(raw_bytes) > MAX_LOCALE_BYTES:
        errors.append(
            f"{rel_path}: locale file exceeds {MAX_LOCALE_BYTES} bytes ({len(raw_bytes)} bytes)"
        )
        return
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except Exception as exc:
        errors.append(f"{rel_path}: invalid UTF-8 JSON ({exc})")
        return
    if not isinstance(parsed, dict):
        errors.append(f"{rel_path}: locale file must be a flat JSON object of string -> string")
        return
    for k, v in parsed.items():
        if not isinstance(k, str) or not isinstance(v, str):
            errors.append(f"{rel_path}: key {k!r} must map to a string value")
            break


def _validate_common_contents(
    files: dict[str, bytes],
    entry_count: int,
    errors: list[str],
) -> dict[str, Any] | None:
    if entry_count > MAX_ENTRY_COUNT:
        errors.append(f"Package exceeds maximum entry count ({entry_count} > {MAX_ENTRY_COUNT})")

    total_bytes = sum(len(data) for data in files.values())
    if total_bytes > MAX_TOTAL_EXTRACTED_BYTES:
        errors.append(
            f"Package exceeds maximum extracted size ({total_bytes} > {MAX_TOTAL_EXTRACTED_BYTES} bytes)"
        )

    for rel_path, raw_bytes in sorted(files.items()):
        if is_macho_header(raw_bytes[:4]):
            errors.append(f"{rel_path}: Mach-O / native binary files are strictly forbidden")

    if "manifest.json" not in files:
        errors.append("Missing required manifest.json at plugin root")
        return None

    manifest_bytes = files["manifest.json"]
    if len(manifest_bytes) > MAX_MANIFEST_BYTES:
        errors.append(
            f"manifest.json exceeds {MAX_MANIFEST_BYTES} bytes ({len(manifest_bytes)} bytes)"
        )
        return None

    try:
        manifest = json.loads(manifest_bytes.decode("utf-8"))
    except Exception as exc:
        errors.append(f"manifest.json is not valid UTF-8 JSON: {exc}")
        return None

    errors.extend(validate_manifest_dict(manifest))

    entry_rel = manifest.get("entry", "main.js") if isinstance(manifest, dict) else None
    if isinstance(entry_rel, str) and entry_rel.strip() and not validate_relative_path(entry_rel, "manifest.entry"):
        if entry_rel not in files:
            errors.append(f"manifest.entry ({entry_rel!r}) not found inside plugin package")
        else:
            try:
                files[entry_rel].decode("utf-8")
            except UnicodeDecodeError as exc:
                errors.append(f"manifest.entry ({entry_rel!r}) must be valid UTF-8 text: {exc}")

    icon_rel = manifest.get("iconFile") if isinstance(manifest, dict) else None
    if isinstance(icon_rel, str) and icon_rel.strip() and not validate_relative_path(icon_rel, "manifest.iconFile"):
        if icon_rel not in files:
            errors.append(f"manifest.iconFile ({icon_rel!r}) not found inside plugin package")
        else:
            icon_bytes = files[icon_rel]
            if len(icon_bytes) > MAX_ICON_BYTES:
                errors.append(
                    f"manifest.iconFile ({icon_rel!r}) exceeds {MAX_ICON_BYTES} bytes ({len(icon_bytes)} bytes)"
                )
            elif not is_valid_image_header(icon_bytes[:16]):
                errors.append(
                    f"manifest.iconFile ({icon_rel!r}) must have a valid PNG, JPEG, or WebP header"
                )

    if isinstance(manifest, dict):
        svg_targets: list[tuple[str, str]] = []
        menu_svg = manifest.get("menuIconFile")
        if isinstance(menu_svg, str) and menu_svg.strip() and not validate_relative_path(menu_svg, "manifest.menuIconFile"):
            svg_targets.append(("manifest.menuIconFile", menu_svg))
        elif "menu-icon.svg" in files:
            svg_targets.append(("menu-icon.svg", "menu-icon.svg"))
        for ci, cmd in enumerate(manifest.get("commands") or []):
            if isinstance(cmd, dict):
                cmd_svg = cmd.get("iconFile")
                if isinstance(cmd_svg, str) and cmd_svg.strip() and not validate_relative_path(cmd_svg, f"manifest.commands[{ci}].iconFile"):
                    svg_targets.append((f"manifest.commands[{ci}].iconFile", cmd_svg))
        for label, rel_svg in svg_targets:
            if rel_svg not in files:
                errors.append(f"{label} ({rel_svg!r}) not found inside plugin package")
            else:
                try:
                    validate_svg(files[rel_svg])
                except ValueError as exc:
                    errors.append(f"{label} ({rel_svg!r}): {exc}")

    for rel_path, raw_bytes in sorted(files.items()):
        parts = rel_path.split("/")
        if len(parts) == 2 and parts[0] == "locales" and parts[1].endswith(".json"):
            _validate_locale_bytes(rel_path, raw_bytes, errors)

    return manifest if isinstance(manifest, dict) else None


def validate_plugin_directory(plugin_dir: Path) -> ValidationReport:
    """Validate an unpacked plugin directory against all DirDeck rules."""
    errors: list[str] = []
    root = Path(plugin_dir)

    if not root.exists():
        raise PluginValidationError([f"Directory does not exist: {root}"])
    if root.is_symlink():
        raise PluginValidationError([f"Plugin root directory must not be a symlink: {root}"])
    if not root.is_dir():
        raise PluginValidationError([f"Path is not a directory: {root}"])

    resolved_root = root.resolve()
    files: dict[str, bytes] = {}
    entry_count = 0

    for dirpath, dirnames, filenames in os.walk(root, topdown=True, followlinks=False):
        current_dir = Path(dirpath)
        dirnames.sort()
        filenames.sort()

        kept_dirs: list[str] = []
        for dname in dirnames:
            dpath = current_dir / dname
            rel = dpath.relative_to(root).as_posix()
            st = os.lstat(dpath)
            if stat.S_ISLNK(st.st_mode):
                errors.append(f"{rel}: symlinks are strictly forbidden inside plugins")
                continue
            if dname.startswith(".") or dname in IGNORED_PACK_DIRS:
                continue
            errors.extend(validate_relative_path(rel, "directory"))
            entry_count += 1
            kept_dirs.append(dname)
        dirnames[:] = kept_dirs

        for fname in filenames:
            fpath = current_dir / fname
            rel = fpath.relative_to(root).as_posix()
            st = os.lstat(fpath)
            if stat.S_ISLNK(st.st_mode):
                errors.append(f"{rel}: symlinks are strictly forbidden inside plugins")
                continue
            if fname.startswith(".") or fname in IGNORED_PACK_FILES:
                continue
            if not stat.S_ISREG(st.st_mode):
                errors.append(f"{rel}: only regular files are allowed inside plugins")
                continue
            errors.extend(validate_relative_path(rel, "file"))
            resolved_file = fpath.resolve()
            try:
                resolved_file.relative_to(resolved_root)
            except ValueError:
                errors.append(f"{rel}: resolved file escapes plugin root directory")
                continue
            entry_count += 1
            if st.st_size > MAX_TOTAL_EXTRACTED_BYTES:
                errors.append(f"{rel}: file exceeds maximum package size ({st.st_size} bytes)")
                continue
            files[rel] = fpath.read_bytes()

    manifest = _validate_common_contents(files, entry_count, errors)
    if errors or manifest is None:
        raise PluginValidationError(errors)

    return ValidationReport(
        plugin_id=manifest["id"],
        version=manifest["version"],
        name=manifest["name"],
        command_count=len(manifest["commands"]),
        file_count=len(files),
        total_bytes=sum(len(b) for b in files.values()),
        permissions=tuple(manifest.get("permissions", [])),
    )


def validate_ddplugin_archive(archive_path: Path) -> ValidationReport:
    """Validate a packaged .ddplugin ZIP archive against all DirDeck rules."""
    errors: list[str] = []
    archive = Path(archive_path)
    if not archive.exists() or not archive.is_file():
        raise PluginValidationError([f"Archive file does not exist: {archive}"])

    files: dict[str, bytes] = {}
    entry_count = 0

    try:
        zf = zipfile.ZipFile(archive, "r")
    except zipfile.BadZipFile as exc:
        raise PluginValidationError([f"{archive}: not a valid ZIP archive ({exc})"]) from exc

    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ENTRY_COUNT:
            errors.append(f"Archive exceeds maximum entry count ({len(infos)} > {MAX_ENTRY_COUNT})")

        # Detect optional single top-level wrapper folder (e.g. plugin-name/manifest.json).
        raw_names = [info.filename for info in infos]
        non_dir_names = [n for n in raw_names if not n.endswith("/")]
        strip_prefix = ""
        if "manifest.json" not in non_dir_names and non_dir_names:
            first_segments = {n.split("/", 1)[0] for n in non_dir_names if "/" in n}
            if len(first_segments) == 1:
                candidate = next(iter(first_segments)) + "/"
                if (candidate + "manifest.json") in non_dir_names:
                    strip_prefix = candidate

        total_bytes = 0
        for info in infos:
            raw_name = info.filename
            entry_count += 1

            # Check symlink mode in Unix external attributes.
            unix_mode = (info.external_attr >> 16) & 0o170000
            if unix_mode == stat.S_IFLNK:
                errors.append(f"{raw_name}: symlink ZIP entries are strictly forbidden")
                continue

            # Validate raw path BEFORE stripping any wrapper prefix.
            check_name = raw_name[:-1] if raw_name.endswith("/") else raw_name
            if check_name:
                errors.extend(validate_relative_path(check_name, "zip entry"))

            if raw_name.endswith("/"):
                continue

            rel_name = raw_name[len(strip_prefix):] if strip_prefix and raw_name.startswith(strip_prefix) else raw_name
            if not rel_name:
                continue

            if info.file_size > MAX_TOTAL_EXTRACTED_BYTES:
                errors.append(f"{rel_name}: declared size exceeds {MAX_TOTAL_EXTRACTED_BYTES} bytes")
                continue

            data = zf.read(info)
            total_bytes += len(data)
            if total_bytes > MAX_TOTAL_EXTRACTED_BYTES:
                errors.append(
                    f"Archive exceeds maximum extracted size ({total_bytes} > {MAX_TOTAL_EXTRACTED_BYTES} bytes)"
                )
                break

            if rel_name in files:
                errors.append(f"{rel_name}: duplicate entry in archive")
                continue
            files[rel_name] = data

    manifest = _validate_common_contents(files, entry_count, errors)
    if errors or manifest is None:
        raise PluginValidationError(errors)

    return ValidationReport(
        plugin_id=manifest["id"],
        version=manifest["version"],
        name=manifest["name"],
        command_count=len(manifest["commands"]),
        file_count=len(files),
        total_bytes=sum(len(b) for b in files.values()),
        permissions=tuple(manifest.get("permissions", [])),
    )


def pack_plugin(plugin_dir: Path, output: Path | None = None) -> tuple[Path, ValidationReport]:
    """Validate plugin_dir and pack it deterministically into a .ddplugin ZIP archive."""
    root = Path(plugin_dir)
    report = validate_plugin_directory(root)

    default_filename = f"{report.plugin_id}-{report.version}.ddplugin"
    if output is None:
        out_path = Path.cwd() / default_filename
    else:
        output = Path(output)
        if output.exists() and output.is_dir():
            out_path = output / default_filename
        elif str(output).endswith(os.sep) or (not output.suffix and not output.exists()):
            output.mkdir(parents=True, exist_ok=True)
            out_path = output / default_filename
        else:
            output.parent.mkdir(parents=True, exist_ok=True)
            out_path = output

    rel_files: list[tuple[str, Path]] = []
    for dirpath, dirnames, filenames in os.walk(root, topdown=True, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and d not in IGNORED_PACK_DIRS)
        for fname in sorted(filenames):
            if fname.startswith(".") or fname in IGNORED_PACK_FILES:
                continue
            fpath = Path(dirpath) / fname
            rel_files.append((fpath.relative_to(root).as_posix(), fpath))

    rel_files.sort(key=lambda pair: pair[0])

    tmp_path = out_path.with_suffix(out_path.suffix + ".tmp")
    try:
        with zipfile.ZipFile(tmp_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
            for rel_posix, fpath in rel_files:
                zinfo = zipfile.ZipInfo(filename=rel_posix, date_time=(2026, 1, 1, 0, 0, 0))
                zinfo.compress_type = zipfile.ZIP_DEFLATED
                zinfo.create_system = 3  # Unix
                zinfo.external_attr = (stat.S_IFREG | 0o644) << 16
                zf.writestr(zinfo, fpath.read_bytes())

        # Self-verify the written archive before atomic rename.
        archive_report = validate_ddplugin_archive(tmp_path)
        os.replace(tmp_path, out_path)
        return out_path, archive_report
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def _slug_from_dir(target_dir: Path) -> str:
    slug = re.sub(r"[^a-zA-Z0-9-]+", "-", target_dir.name.lower()).strip("-")
    return slug or "sample-plugin"


def init_plugin_scaffold(
    target_dir: Path,
    plugin_id: str | None = None,
    name: str | None = None,
    template: str = "studio",
) -> Path:
    """Create a complete, immediately valid starter DirDeck plugin directory."""
    if template not in ALLOWED_PRESENTATIONS:
        raise ValueError(f"Unsupported template {template!r}; expected one of {sorted(ALLOWED_PRESENTATIONS)}")

    root = Path(target_dir)
    if root.exists() and any(root.iterdir()):
        raise FileExistsError(f"Target directory is not empty: {root}")

    slug = _slug_from_dir(root)
    resolved_id = plugin_id or f"com.example.{slug}"
    if not PLUGIN_ID_RE.match(resolved_id):
        raise ValueError(f"Invalid plugin id: {resolved_id!r}")

    resolved_name = name or " ".join(part.capitalize() for part in slug.split("-"))
    (root / "locales").mkdir(parents=True, exist_ok=True)

    manifest = {
        "schemaVersion": 1,
        "id": resolved_id,
        "name": resolved_name,
        "localizedName": {
            "en": resolved_name,
            "zh-Hans": resolved_name,
        },
        "version": "1.0.0",
        "author": "Your Name",
        "summary": "Summarize selected files with SHA-256 digests and formatted metadata.",
        "localizedSummary": {
            "en": "Summarize selected files with SHA-256 digests and formatted metadata.",
            "zh-Hans": "汇总所选文件的体积与 SHA-256 校验信息。",
        },
        "category": "utility",
        "icon": "puzzlepiece.extension",
        "iconFile": None,
        "entry": "main.js",
        "permissions": ["files.read", "hash", "clipboard.write"],
        "allowedDomains": [],
        "timeoutSeconds": 30,
        "settingsSchema": None,
        "commands": [
            {
                "id": "inspect",
                "title": f"Run {resolved_name}…",
                "localizedTitle": {
                    "en": f"Run {resolved_name}…",
                    "zh-Hans": f"运行 {resolved_name}…",
                },
                "subtitle": "Inspect selected files and copy a formatted report",
                "localizedSubtitle": {
                    "en": "Inspect selected files and copy a formatted report",
                    "zh-Hans": "检查所选文件并复制格式化报告",
                },
                "icon": "puzzlepiece.extension",
                "presentation": template,
                "windowSize": {"width": 760, "height": 520} if template != "instant" else None,
                "match": {
                    "target": "files",
                    "anyFile": True,
                    "extensions": [],
                    "fileNames": [],
                    "minSelection": 1,
                    "maxSelection": 50,
                },
            }
        ],
    }

    en_locale = {
        "title": resolved_name,
        "section.options": "Options",
        "field.includeHash": "Include SHA-256 Hash",
        "action.copy": "Copy Report",
        "status.copied": "Copied report for {count} file(s) to clipboard.",
    }
    zh_locale = {
        "title": resolved_name,
        "section.options": "选项",
        "field.includeHash": "包含 SHA-256 校验值",
        "action.copy": "复制报告",
        "status.copied": "已复制 {count} 个文件的报告到剪贴板。",
    }

    if template == "instant":
        main_js = '''"use strict";

function buildReport(items) {
  return items.map(function (item) {
    dirdeck.checkCancelled();
    var digest = dirdeck.hash.digestFile("sha256", item.path);
    return item.name + "  (" + item.size + " bytes)\\n  SHA-256: " + digest;
  }).join("\\n\\n");
}

globalThis.dirdeckPlugin = {
  prepare: function () {
    return {
      mode: "instant",
      title: dirdeck.t("title", "File Report"),
      initialValues: {},
      actions: []
    };
  },

  handleAction: function (ctx) {
    var items = ctx.items || [];
    var report = buildReport(items);
    return {
      ok: true,
      message: dirdeck.t("status.copied", "Copied report for {count} file(s) to clipboard.")
        .replace("{count}", String(items.length)),
      copiedText: report,
      keepOpen: false
    };
  }
};
'''
    else:
        studio_mode = "studio" if template == "studio" else "form"
        js_title_literal = json.dumps(resolved_name, ensure_ascii=False)
        main_js = f'''"use strict";

function buildReport(items, includeHash) {{
  return items.map(function (item) {{
    dirdeck.checkCancelled();
    var line = item.name + " (" + item.size + " bytes)";
    if (includeHash) {{
      line += "\\n  SHA-256: " + dirdeck.hash.digestFile("sha256", item.path);
    }}
    return line;
  }}).join("\\n\\n");
}}

function buildSchema() {{
  return {{
    sections: [
      {{
        id: "options",
        title: dirdeck.t("section.options", "Options"),
        fields: [
          {{
            id: "includeHash",
            kind: "toggle",
            label: dirdeck.t("field.includeHash", "Include SHA-256 Hash"),
            defaultValue: true
          }}
        ]
      }}
    ]
  }};
}}

function buildPreview(items, values) {{
  var includeHash = values.includeHash !== false;
  var text = buildReport(items, includeHash);
  var stats = [
    {{ label: "Files", value: String(items.length), tone: "info" }}
  ];
  return {{
    preview: {{
      kind: "textPreview",
      text: text,
      language: "text",
      stats: stats,
      copyable: true
    }},
    statusBadges: stats,
    footerSummary: items.length + " file(s)"
  }};
}}

globalThis.dirdeckPlugin = {{
  prepare: function (ctx) {{
    var values = {{ includeHash: true }};
    var bundle = buildPreview(ctx.items || [], values);
    return {{
      mode: "{studio_mode}",
      title: dirdeck.t("title", {js_title_literal}),
      subtitle: (ctx.items || []).length + " file(s) selected",
      size: {{ width: 760, height: 520 }},
      initialValues: values,
      schema: buildSchema(),
      studioLayout: "split",
      preview: bundle.preview,
      statusBadges: bundle.statusBadges,
      footerSummary: bundle.footerSummary,
      actions: [
        {{
          id: "copy",
          title: dirdeck.t("action.copy", "Copy Report"),
          systemImage: "doc.on.doc",
          role: "primary",
          closesOnSuccess: false
        }}
      ]
    }};
  }},

  renderPreview: function (ctx) {{
    dirdeck.checkCancelled();
    return buildPreview(ctx.items || [], ctx.values || {{}});
  }},

  handleAction: function (ctx) {{
    dirdeck.checkCancelled();
    var items = ctx.items || [];
    var includeHash = !(ctx.values && ctx.values.includeHash === false);
    var report = buildReport(items, includeHash);
    return {{
      ok: true,
      message: dirdeck.t("status.copied", "Copied report for {{count}} file(s) to clipboard.")
        .replace("{{count}}", String(items.length)),
      copiedText: report,
      keepOpen: true
    }};
  }}
}};
'''

    (root / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (root / "main.js").write_text(main_js, encoding="utf-8")
    (root / "locales" / "en.json").write_text(
        json.dumps(en_locale, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (root / "locales" / "zh-Hans.json").write_text(
        json.dumps(zh_locale, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    validate_plugin_directory(root)
    return root


def test_plugin_offline(
    plugin_dir: Path,
    fixture_dir: Path | None = None,
    command_id: str | None = None,
) -> dict[str, Any]:
    """Validate and smoke-test a plugin offline inside macOS jsc (or node) with a Swift-faithful mock host."""
    root = Path(plugin_dir)
    validate_plugin_directory(root)
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    entry_js = (root / manifest.get("entry", "main.js")).read_text(encoding="utf-8")

    jsc_path = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc")
    if jsc_path.exists():
        runner = [str(jsc_path)]
        print_fn = "print"
    elif shutil.which("node"):
        runner = ["node"]
        print_fn = "console.log"
    else:
        raise RuntimeError("Neither macOS jsc nor node is available to execute plugin tests.")

    locale_table: dict[str, str] = {}
    en_locale = root / "locales" / "en.json"
    if en_locale.is_file():
        locale_table = json.loads(en_locale.read_text(encoding="utf-8"))

    items: list[dict[str, Any]] = []
    file_texts: dict[str, str] = {}
    file_hashes: dict[str, dict[str, str]] = {}
    if fixture_dir is not None and fixture_dir.is_symlink():
        raise ValueError("Fixture directory cannot be a symbolic link")
    if fixture_dir is not None and fixture_dir.is_dir():
        for fpath in sorted(fixture_dir.rglob("*")):
            if fpath.name.startswith("."):
                continue
            info = fpath.lstat()
            is_link = stat.S_ISLNK(info.st_mode)
            if not is_link and not stat.S_ISREG(info.st_mode):
                continue
            # Preserve the selected path, including a broken link, without exposing its target.
            pstr = str(fpath.absolute())
            items.append({
                "path": pstr,
                "name": fpath.name,
                "stem": fpath.stem,
                "extension": fpath.suffix.lstrip(".").lower(),
                "isDirectory": False,
                "isSymbolicLink": is_link,
                "size": 0 if is_link else info.st_size,
            })
            if not is_link:
                with os.fdopen(os.open(fpath, os.O_RDONLY | os.O_NOFOLLOW), "rb") as stream:
                    raw = stream.read()
                try:
                    file_texts[pstr] = raw.decode("utf-8")
                except UnicodeDecodeError:
                    file_texts[pstr] = ""
                file_hashes[pstr] = {
                    "md5": hashlib.md5(raw).hexdigest(),
                    "sha1": hashlib.sha1(raw).hexdigest(),
                    "sha256": hashlib.sha256(raw).hexdigest(),
                    "sha384": hashlib.sha384(raw).hexdigest(),
                    "sha512": hashlib.sha512(raw).hexdigest(),
                }
    else:
        sample = "/mock/sample.txt"
        sample_raw = b"Hello DirDeck"
        items.append({
            "path": sample,
            "name": "sample.txt",
            "stem": "sample",
            "extension": "txt",
            "isDirectory": False,
            "isSymbolicLink": False,
            "size": len(sample_raw),
        })
        file_texts[sample] = "Hello DirDeck"
        file_hashes[sample] = {
            "md5": hashlib.md5(sample_raw).hexdigest(),
            "sha1": hashlib.sha1(sample_raw).hexdigest(),
            "sha256": hashlib.sha256(sample_raw).hexdigest(),
            "sha384": hashlib.sha384(sample_raw).hexdigest(),
            "sha512": hashlib.sha512(sample_raw).hexdigest(),
        }

    commands = manifest.get("commands") or []
    previews = (manifest.get("contributions") or {}).get("previews") or []
    chosen_cmd = command_id or (commands[0]["id"] if commands else None)
    chosen_preview = previews[0]["id"] if (not chosen_cmd and previews) else None

    harness = f"""
"use strict";
var _locale = {json.dumps(locale_table, ensure_ascii=False)};
var _fileTexts = {json.dumps(file_texts, ensure_ascii=False)};
var _fileHashes = {json.dumps(file_hashes, ensure_ascii=False)};
var _items = {json.dumps(items, ensure_ascii=False)};
var _store = Object.create(null);
var _secrets = Object.create(null);
var _staged = Object.create(null);
globalThis.dirdeck = {{
  checkCancelled: function () {{}},
  log: function () {{}},
  progress: function () {{}},
  t: function (k, fb) {{ return Object.prototype.hasOwnProperty.call(_locale, k) ? _locale[k] : (fb !== undefined ? fb : k); }},
  files: {{
    stat: function (p) {{
      var it = _items.find(function (x) {{ return x.path === p; }});
      return it
        ? {{ path: it.path, name: it.name, isDirectory: it.isDirectory, size: it.size, modifiedAt: "2026-01-01T00:00:00Z" }}
        : {{ path: p, name: p.split("/").pop(), isDirectory: false, size: 0, modifiedAt: "2026-01-01T00:00:00Z" }};
    }},
    metadata: function (p) {{
      var name = p.split("/").pop() || "";
      var dot = name.lastIndexOf(".");
      return {{
        path: p, name: name, extension: dot > 0 ? name.slice(dot + 1).toLowerCase() : "",
        isDirectory: false, isHidden: name.indexOf(".") === 0,
        size: (_fileTexts[p] || "").length,
        createdAt: "2026-01-01T00:00:00Z", modifiedAt: "2026-01-01T00:00:00Z",
        uti: "public.plain-text", finderTags: [], rawFinderTags: []
      }};
    }},
    readText: function (p) {{ return _fileTexts[p] || ""; }},
    readBytesBase64: function () {{ return ""; }},
    listDirectory: function () {{
      return _items.filter(function (x) {{ return !x.isSymbolicLink; }}).map(function (x) {{
        return {{ path: x.path, relativePath: x.name, name: x.name, stem: x.stem, extension: x.extension, isDirectory: x.isDirectory, size: x.size }};
      }});
    }},
    writeStagedText: function (rel, txt) {{ _staged[rel] = txt; return {{ stagedPath: "/mock/staged/" + rel, byteSize: txt.length }}; }},
    writeStagedBytesBase64: function (rel, b64) {{ _staged[rel] = b64; return {{ stagedPath: "/mock/staged/" + rel, byteSize: b64.length }}; }},
    copyToStaged: function (p, rel) {{ return {{ stagedPath: "/mock/staged/" + rel, byteSize: 16 }}; }},
    searchContent: function () {{ return []; }}
  }},
  doc: {{
    extractLayout: function (p) {{
      var txt = _fileTexts[p] || "";
      return {{
        sourceKind: "pdf-text", pageCount: 1, hasTextLayer: txt.length > 0, text: txt,
        pages: [{{ pageNumber: 1, width: 595, height: 842, blocks: txt ? [{{ text: txt, x: 0.05, y: 0.05, width: 0.9, height: 0.04 }}] : [] }}],
        tables: []
      }};
    }}
  }},
  ocr: {{
    recognize: function (p) {{
      var txt = _fileTexts[p] || "";
      return {{
        sourceKind: "vision-ocr", pageCount: 1, hasTextLayer: txt.length > 0, text: txt,
        pages: [{{ pageNumber: 1, width: 1000, height: 1000, blocks: txt ? [{{ text: txt, x: 0.05, y: 0.05, width: 0.9, height: 0.04, confidence: 0.98 }}] : [] }}]
      }};
    }}
  }},
  image: {{
    info: function () {{ return {{ width: 1200, height: 800, pixelWidth: 1200, pixelHeight: 800, orientation: 1, format: "png", hasAlpha: false, byteSize: 4096, frameCount: 1, hasGPS: false }}; }},
    palette: function () {{ return {{ colors: ["#4F46E5", "#0EA5E9"] }}; }},
    transform: function (p, spec) {{ return {{ stagedPath: "/mock/staged/" + ((spec && spec.outputName) || "out.png"), width: 1200, height: 800, byteSize: 1024 }}; }}
  }},
  canvas: {{
    render: function (spec) {{ return {{ stagedPath: "/mock/staged/" + ((spec && spec.outputFileName) || "canvas.png"), width: spec.width || 800, height: spec.height || 600, byteSize: 2048, format: spec.outputFormat || "png" }}; }},
    measureText: function (spec) {{ return {{ width: (spec.text || "").length * ((spec.fontSize || 16) * 0.6), height: (spec.fontSize || 16) * 1.3, lineCount: 1 }}; }}
  }},
  pdf: {{
    info: function () {{ return {{ pageCount: 1, isLocked: false, isEncrypted: false, allowsCopying: true, allowsPrinting: true, title: "", author: "", pageSizes: [{{ width: 595, height: 842 }}] }}; }},
    merge: function () {{ return {{ stagedPath: "/mock/staged/merged.pdf", pageCount: 1, byteSize: 1024 }}; }},
    split: function () {{ return {{ outputs: [{{ stagedPath: "/mock/staged/part-1.pdf", name: "part-1.pdf", pageCount: 1, byteSize: 512 }}] }}; }},
    extractPages: function () {{ return {{ stagedPath: "/mock/staged/extracted.pdf", pageCount: 1, byteSize: 512 }}; }},
    compress: function () {{ return {{ stagedPath: "/mock/staged/compressed.pdf", pageCount: 1, sourceByteSize: 1024, byteSize: 512, didReduceSize: true }}; }},
    rotate: function () {{ return {{ stagedPath: "/mock/staged/rotated.pdf", pageCount: 1, byteSize: 512 }}; }},
    toImages: function () {{ return {{ pageCount: 1, byteSize: 512, images: [{{ stagedPath: "/mock/staged/page-1.jpg", name: "page-1.jpg", byteSize: 512 }}] }}; }},
    fromImages: function () {{ return {{ stagedPath: "/mock/staged/images.pdf", pageCount: 1, byteSize: 512 }}; }},
    watermark: function () {{ return {{ stagedPath: "/mock/staged/watermarked.pdf", pageCount: 1, byteSize: 512 }}; }}
  }},
  media: {{
    info: function (p) {{ return {{ path: p, durationSeconds: 10, width: 1920, height: 1080, fps: 30, hasAudio: true, hasVideo: true }}; }},
    extractFrames: function () {{ return {{ frames: [{{ stagedPath: "/mock/staged/frame-1.jpg", timestamp: 5, width: 640, height: 360, byteSize: 1024 }}] }}; }},
    extractAudio: function () {{ return {{ stagedPath: "/mock/staged/audio.m4a", name: "audio.m4a", byteSize: 1024 }}; }}
  }},
  convert: {{
    formats: function () {{ return {{ sourceFormat: "png", category: "image", targets: ["jpg", "webp", "heic"] }}; }},
    run: function (p, target) {{ return {{ stagedPath: "/mock/staged/converted." + target, name: "converted." + target, byteSize: 1024 }}; }}
  }},
  archive: {{
    list: function () {{ return {{ totalEntries: 0, entries: [] }}; }},
    extract: function () {{ return {{ directory: "/mock/staged/unzip", files: [] }}; }},
    create: function () {{ return {{ stagedPath: "/mock/staged/archive.zip", entryCount: 1, byteSize: 512 }}; }}
  }},
  hash: {{
    digest: function (algo, txt) {{ return String(algo || "sha256").toLowerCase() + ":" + String(txt || "").length; }},
    digestFile: function (algo, p) {{
      var a = String(algo || "sha256").toLowerCase().replace(/-/g, "");
      return (_fileHashes[p] && _fileHashes[p][a]) || (a + ":mock");
    }}
  }},
  folder: {{ diff: function () {{ return {{ leftOnly: 0, rightOnly: 0, updates: 0, conflicts: 0, unchanged: 0, items: [] }}; }} }},
  workspace: {{ pickDirectory: function () {{ return null; }}, pickFiles: function () {{ return []; }}, reveal: function () {{ return true; }}, openFolder: function () {{ return true; }} }},
  clipboard: {{ readText: function () {{ return ""; }}, writeText: function () {{ return true; }}, writeImage: function () {{ return true; }} }},
  storage: {{
    get: function (k) {{ return Object.prototype.hasOwnProperty.call(_store, k) ? _store[k] : null; }},
    set: function (k, v) {{ _store[k] = v; }},
    remove: function (k) {{ delete _store[k]; }},
    keys: function (prefix) {{ return Object.keys(_store).filter(function (k) {{ return !prefix || k.indexOf(prefix) === 0; }}); }}
  }},
  secrets: {{
    get: function (k) {{ return Object.prototype.hasOwnProperty.call(_secrets, k) ? _secrets[k] : null; }},
    set: function (k, v) {{ _secrets[k] = v; }},
    remove: function (k) {{ delete _secrets[k]; }}
  }},
  http: {{
    request: function () {{ return {{ status: 200, headers: {{}}, bodyText: "{{}}", bodyBase64: null }}; }},
    uploadFile: function () {{ return {{ status: 200, headers: {{}}, bodyText: "{{}}", bodyBase64: null }}; }},
    downloadToStaged: function (req) {{ return {{ status: 200, headers: {{}}, stagedPath: "/mock/staged/" + ((req && req.relativePath) || "download.bin"), byteSize: 16 }}; }}
  }}
}};
{entry_js}
var summary = {{ pluginId: {json.dumps(manifest["id"])}, ok: false }};
var cmdId = {json.dumps(chosen_cmd)};
var previewId = {json.dumps(chosen_preview)};
if (cmdId) {{
  var ctx = {{ invocationId: "test-1", pluginId: summary.pluginId, commandId: cmdId, locale: "en", appearance: "dark", targetDirectory: "/mock", items: _items, settings: {{}}, values: {{}} }};
  var prep = globalThis.dirdeckPlugin.prepare(ctx);
  if (!prep || typeof prep !== "object" || !prep.mode) throw new Error("prepare() must return an object with mode");
  summary.commandId = cmdId;
  summary.mode = prep.mode;
  summary.prepareTitle = prep.title || "";
  if (typeof globalThis.dirdeckPlugin.renderPreview === "function" && prep.mode !== "instant") {{
    var prev = globalThis.dirdeckPlugin.renderPreview(Object.assign({{}}, ctx, {{ values: prep.initialValues || {{}} }}));
    summary.renderedPreviewKind = (prev && prev.preview && prev.preview.kind) || null;
  }}
  if (typeof globalThis.dirdeckPlugin.handleAction === "function") {{
    var firstAction = (prep.actions && prep.actions[0] && prep.actions[0].id) || "run";
    var act = globalThis.dirdeckPlugin.handleAction(Object.assign({{}}, ctx, {{ actionId: firstAction, values: prep.initialValues || {{}} }}));
    if (!act || typeof act !== "object" || typeof act.ok !== "boolean") throw new Error("handleAction() must return {{ ok: boolean }}");
    summary.actionId = firstAction;
    summary.actionOk = act.ok;
  }}
  summary.ok = true;
}} else if (previewId) {{
  var openRes = globalThis.dirdeckPlugin.previewOpen({{ providerId: previewId, file: _items[0], locale: "en" }});
  if (!openRes || typeof openRes.pageCount !== "number") throw new Error("previewOpen() must return pageCount");
  var pageRes = globalThis.dirdeckPlugin.previewRender({{ providerId: previewId, locale: "en", file: _items[0], pageIndex: 0, targetWidth: 800, targetHeight: 600 }});
  if (!pageRes || (!pageRes.stagedImagePath && !pageRes.canvas)) throw new Error("previewRender() must return stagedImagePath or canvas");
  summary.previewId = previewId;
  summary.pageCount = openRes.pageCount;
  summary.renderedKind = pageRes.stagedImagePath ? "stagedImagePath" : "canvas";
  summary.ok = true;
}}
{print_fn}(JSON.stringify(summary));
"""
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
        tf.write(harness)
        script_path = Path(tf.name)
    try:
        proc = subprocess.run(runner + [str(script_path)], capture_output=True, text=True, timeout=30)
    finally:
        script_path.unlink(missing_ok=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Plugin JS test failed:\n{proc.stderr or proc.stdout}")
    lines = [ln for ln in proc.stdout.strip().splitlines() if ln.strip()]
    if not lines:
        raise RuntimeError("Plugin JS test produced no JSON output")
    return json.loads(lines[-1])


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="pack_plugin.py",
        description="Validate, test, scaffold, and package DirDeck plugins (.ddplugin).",
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--init",
        metavar="DIR",
        help="Scaffold a ready-to-run starter plugin in DIR.",
    )
    mode.add_argument(
        "--validate",
        nargs="+",
        metavar="PATH",
        help="Validate one or more plugin directories or .ddplugin archives without packing.",
    )
    mode.add_argument(
        "--test",
        metavar="DIR",
        help="Validate and smoke-test a plugin offline in jsc/node with a mock DirDeck host.",
    )
    parser.add_argument(
        "plugin_dir",
        nargs="?",
        help="Plugin source directory to validate and pack into a .ddplugin archive.",
    )
    parser.add_argument(
        "-o",
        "--output",
        metavar="PATH",
        help="Output .ddplugin file path or destination directory (default: current directory).",
    )
    parser.add_argument("--fixture", metavar="DIR", help="Fixture files directory when using --test.")
    parser.add_argument("--command", metavar="ID", help="Specific command ID to run when using --test.")
    parser.add_argument("--id", dest="plugin_id", help="Plugin ID when using --init.")
    parser.add_argument("--name", dest="plugin_name", help="Display name when using --init.")
    parser.add_argument(
        "--template",
        choices=sorted(ALLOWED_PRESENTATIONS),
        default="studio",
        help="Starter template presentation mode when using --init (default: studio).",
    )
    return parser


def main(argv: Iterable[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        if args.init:
            created = init_plugin_scaffold(
                Path(args.init),
                plugin_id=args.plugin_id,
                name=args.plugin_name,
                template=args.template,
            )
            print(f"Created starter DirDeck plugin at {created}")
            return 0

        if args.validate:
            for raw_target in args.validate:
                target = Path(raw_target)
                if target.is_dir():
                    report = validate_plugin_directory(target)
                else:
                    report = validate_ddplugin_archive(target)
                print(
                    f"OK {report.plugin_id}@{report.version} "
                    f"({report.command_count} command(s), {report.file_count} file(s), {report.total_bytes} bytes)"
                )
            return 0

        if args.test:
            summary = test_plugin_offline(
                Path(args.test),
                fixture_dir=Path(args.fixture) if args.fixture else None,
                command_id=args.command,
            )
            print(json.dumps(summary, ensure_ascii=False))
            return 0

        if args.plugin_dir:
            out_path, report = pack_plugin(
                Path(args.plugin_dir),
                output=Path(args.output) if args.output else None,
            )
            print(
                f"Packed {report.plugin_id}@{report.version} -> {out_path} "
                f"({report.file_count} file(s), {out_path.stat().st_size} bytes)"
            )
            return 0

        parser.print_help(sys.stderr)
        return 2
    except PluginValidationError as exc:
        print(f"Plugin validation failed:\n{exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
