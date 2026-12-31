"""Resolve fork workflow runs using only trusted repository API responses."""
from pathlib import Path
import sys
import unittest
from urllib.parse import parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from review_target import find_pull_request


class ReviewTargetTests(unittest.TestCase):
    def setUp(self):
        self.repo = 'owner/plugins'
        fork = {'owner': {'login': 'contributor'}, 'full_name': 'contributor/plugins'}
        self.run = {'pull_requests': [], 'head_repository': fork, 'head_sha': 'a' * 40,
                    'head_branch': 'feature/示例+tools&base=other#1'}
        self.head = {'repo': fork, 'ref': self.run['head_branch'], 'sha': self.run['head_sha']}
        self.base = {'repo': {'full_name': self.repo}, 'ref': 'main'}
        self.pr = {'number': 12, 'state': 'open', 'head': self.head, 'base': self.base}

    def test_fork_without_linked_pulls_queries_encoded_branch(self):
        def api(path):
            endpoint, _, query = path.partition('?')
            self.assertEqual(endpoint, 'pulls')
            self.assertIn('head=contributor%3A', query)
            params = parse_qs(query)
            self.assertEqual(params['head'], ['contributor:' + self.run['head_branch']])
            self.assertEqual(params['state'], ['open'])
            self.assertEqual(params['base'], ['main'])
            return [self.pr | {'number': 9, 'state': 'closed'}, self.pr]

        number = find_pull_request(api, self.repo, self.run)
        self.assertIs(type(number), int)
        self.assertEqual(number, 12)

    def test_rejects_missing_ambiguous_stale_or_mismatched_pulls(self):
        cases = {
            'none': [],
            'multiple': [self.pr, self.pr | {'number': 13}],
            'closed': [self.pr | {'state': 'closed'}],
            'stale': [self.pr | {'head': self.head | {'sha': 'b' * 40}}],
            'different fork': [self.pr | {'head': self.head | {'repo': {'full_name': 'other/plugins'}}}],
            'different branch': [self.pr | {'head': self.head | {'ref': 'another'}}],
            'different target': [self.pr | {'base': self.base | {'repo': {'full_name': 'owner/other'}}}],
            'different base': [self.pr | {'base': self.base | {'ref': 'staging'}}],
        }
        for label, pulls in cases.items():
            with self.subTest(label), self.assertRaises(SystemExit):
                find_pull_request(lambda path: pulls, self.repo, self.run)
