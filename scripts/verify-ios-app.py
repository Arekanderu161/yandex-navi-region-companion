"""Check the built app's required location settings before distributing it."""

import plistlib
import sys
import zipfile
from pathlib import Path


def verify(path):
    if path.is_dir():
        with (path / "Info.plist").open("rb") as source:
            info = plistlib.load(source)
    else:
        with zipfile.ZipFile(path) as archive:
            info = plistlib.loads(
                archive.read("Payload/RegionCompanion.app/Info.plist")
            )

    modes = info.get("UIBackgroundModes")
    if not isinstance(modes, list) or "location" not in modes:
        raise ValueError(
            "UIBackgroundModes must be an array containing 'location'; "
            "enabling background location without it terminates the app."
        )
    if info.get("NSSupportsLiveActivities") is not True:
        raise ValueError("NSSupportsLiveActivities must be true.")
    for key in (
        "NSLocationWhenInUseUsageDescription",
        "NSLocationAlwaysAndWhenInUseUsageDescription",
    ):
        if not isinstance(info.get(key), str) or not info[key].strip():
            raise ValueError(f"{key} must contain a location permission explanation.")
    print(f"Verified {path}: background location, permission descriptions, Live Activities.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python verify-ios-app.py <RegionCompanion.app|RegionCompanion.ipa>")
    try:
        verify(Path(sys.argv[1]))
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        sys.exit(f"iOS app configuration check failed: {error}")
