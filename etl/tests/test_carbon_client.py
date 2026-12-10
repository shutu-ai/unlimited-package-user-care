import unittest

from etl.carbon_client import CarbonJdbcClient


class CarbonRedactionTests(unittest.TestCase):
    def test_redacts_secret_values_containing_spaces_and_quotes(self):
        value = "\n".join([
            "java -Dpassword=my secret value -Dtoken='quoted secret'",
            "safe=line",
        ])
        redacted = CarbonJdbcClient._redact(value)
        self.assertNotIn("my secret value", redacted)
        self.assertNotIn("quoted secret", redacted)
        self.assertIn("password=<redacted>", redacted)
        self.assertNotIn("-Dtoken=", redacted)
        self.assertIn("safe=line", redacted)


if __name__ == "__main__":
    unittest.main()
