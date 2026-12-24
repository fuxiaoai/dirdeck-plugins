#!/usr/bin/env python3
"""DirDeck Plugin Validator, Packager, and Starter Scaffold CLI.

Stdlib-only Python 3 tool matching DirDeck's native PluginPackageInstaller and
PluginManifest validation rules.

Usage:
  pack_plugin.py --init <dir> [--id <id>] [--name <name>] [--template studio|form|instant]
  pack_plugin.py --validate <plugin_dir_or_ddplugin> [...]
  pack_plugin.py <plugin_dir> [-o <output_file_or_dir>]
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import os
import re
import stat
import sys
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
MAX_SELECTION_LIMIT = 1000
MIN_TIMEOUT_SECONDS = 5
MAX_TIMEOUT_SECONDS = 120

PLUGIN_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$")
COMMAND_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
SEMVER_RE = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")
DOMAIN_LABEL_RE = re.compile(r"^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$")

ALLOWED_CATEGORIES = frozenset({"media", "text", "files", "dev", "utility"})
ALLOWED_PERMISSIONS = frozenset({
    "files.read",
    "files.write",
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
        if "network" in permission_set and len(allowed_domains) == 0:
            errors.append(
                "manifest.allowedDomains must be non-empty when 'network' permission is requested"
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

    commands = manifest.get("commands")
    if not isinstance(commands, list) or not (1 <= len(commands) <= MAX_COMMANDS):
        errors.append(f"manifest.commands must contain between 1 and {MAX_COMMANDS} commands")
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
    var digest = dirdeck.hash.sha256File(item.path);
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
      line += "\\n  SHA-256: " + dirdeck.hash.sha256File(item.path);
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


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="pack_plugin.py",
        description="Validate, scaffold, and package DirDeck plugins (.ddplugin).",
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
