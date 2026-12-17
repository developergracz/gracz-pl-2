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
