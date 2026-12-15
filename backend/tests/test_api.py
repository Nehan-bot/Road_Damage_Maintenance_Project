"""Fast, side-effect-limited API safety checks."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException

from backend import auth, main, storage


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

    def test_public_map_returns_rounded_anonymous_summaries(self):
        rows = [{
            "id": 12,
            "filename": "private-user-file.jpg",
            "created_at": "2026-12-15T12:30:00+00:00",
            "detection_count": 1,
            "priority": "High",
            "latitude": 12.9716123,
            "longitude": 77.5946234,
            "detections": [{"class_name": "pothole", "confidence": 0.91234}],
            "owner_uid": "private-user-id",
        }]
        with patch.object(main, "list_shared_map_inspections", return_value=rows):
            response = main.public_damage_map(limit=50)

        self.assertEqual(response[0]["latitude"], 12.972)
        self.assertEqual(response[0]["longitude"], 77.595)
        self.assertEqual(response[0]["filename"], "Public maintenance report")
        self.assertEqual(response[0]["created_at"], "2026-12-15")
        self.assertNotIn("owner_uid", response[0])

    def test_local_image_storage_round_trips_bytes(self):
        with TemporaryDirectory() as directory:
            with patch.object(storage, "IMAGE_STORAGE_BACKEND", "local"):
                key = storage.save_image_object("inspection.jpg", b"jpeg-bytes", Path(directory))
                result = storage.load_image_object(key, Path(directory))

        self.assertEqual(result, b"jpeg-bytes")


if __name__ == "__main__":
    unittest.main()
