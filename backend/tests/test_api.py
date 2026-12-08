"""Fast, side-effect-limited API safety checks."""

import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend import auth, main


class ApiSafetyChecks(unittest.TestCase):
    def test_liveness_is_independent_of_models_and_database(self):
        self.assertEqual(main.liveness(), {"status": "alive"})

    def test_auth_required_rejects_missing_bearer_token(self):
        with patch.object(auth, "AUTH_REQUIRED", True):
            with self.assertRaises(HTTPException) as error:
                auth.get_current_user(None)
        self.assertEqual(error.exception.status_code, 401)

    def test_upload_size_limit_returns_413_without_running_models(self):
        with patch.object(main, "MAX_UPLOAD_BYTES", 1024):
            with self.assertRaises(HTTPException) as error:
                main.validate_upload_size(1025)
        self.assertEqual(error.exception.status_code, 413)

    def test_invalid_image_is_rejected_before_inference(self):
        with self.assertRaises(HTTPException) as error:
            main.decode_road_image(b"not really an image")
        self.assertEqual(error.exception.status_code, 400)

    def test_empty_image_is_rejected(self):
        with self.assertRaises(HTTPException) as error:
            main.decode_road_image(b"")
        self.assertEqual(error.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
