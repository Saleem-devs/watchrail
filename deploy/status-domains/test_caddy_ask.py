"""Check the Caddy entrypoint and ask URL template with a form-style query parser."""
import os
from pathlib import Path
import re
import subprocess
import unittest
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
ENTRYPOINT = HERE / 'caddy-entrypoint.sh'


class CaddyAskTests(unittest.TestCase):
    def test_ask_key_round_trips_through_the_shipped_template(self):
        template = re.search(r'^\s*ask (\S+)$', (HERE / 'Caddyfile').read_text(), re.M)[1]
        placeholder = re.search(r'\{\$(\w+)\}', template)
        for secret in (
            'abc123ef' * 8,
            '0123456789abcdefghijklmnopqrstuvw+/=',
            'a' * 64 + '%2B&=?# $é',
        ):
            with self.subTest(secret=secret):
                env = {'PATH': os.environ['PATH'], 'STATUS_DOMAIN_CADDY_ASK_SECRET': secret}
                value = subprocess.check_output(
                    ['sh', ENTRYPOINT, 'printenv', placeholder[1]], env=env, text=True,
                ).rstrip('\n')
                url = template.replace(placeholder[0], value)
                self.assertEqual(parse_qs(urlsplit(url).query), {'key': [secret]})

    def test_missing_secret_prevents_startup(self):
        result = subprocess.run(
            ['sh', ENTRYPOINT, 'true'], env={'PATH': os.environ['PATH']}, capture_output=True,
        )
        self.assertNotEqual(result.returncode, 0)


if __name__ == '__main__':
    unittest.main()
