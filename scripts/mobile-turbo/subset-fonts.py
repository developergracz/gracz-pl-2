"""Generate Polish glyphs from the existing OFL fonts. Requires fonttools 4.61.1 and Brotli 1.1."""
from pathlib import Path
import subprocess
import sys

fonts = Path(__file__).resolve().parents[2] / "maintenance-site/assets/fonts"
for family in ("opensans", "montserrat"):
    subprocess.run([
        sys.executable, "-m", "fontTools.subset", str(fonts / (family + "-latin-ext.woff2")),
        "--text=ĄąĆćĘęŁłŃńŚśŹźŻż", "--flavor=woff2", "--layout-features=*",
        "--name-IDs=*", "--name-languages=*", "--no-ignore-missing-unicodes",
        "--output-file=" + str(fonts / (family + "-pl-1.woff2")),
    ], check=True)
    # Keep the original variable weights, shaping, hinting and names. The full
    # Latin face remains the fallback outside these common Polish UI characters.
    subprocess.run([
        sys.executable, "-m", "fontTools.subset", str(fonts / (family + "-latin.woff2")),
        "--unicodes=0020-007E,00A0,00A7,00A9,00AB,00AD,00B0,00B7,00BB,00D3,00D7,00F3,00F7,2000-206F,20AC,2122,2191,2193,2212,2215,FEFF,FFFD",
        "--flavor=woff2", "--layout-features=*", "--name-IDs=*", "--name-languages=*",
        "--output-file=" + str(fonts / (family + "-ui-1.woff2")),
    ], check=True)
