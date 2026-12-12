import os
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs


root = Path(SPECPATH).resolve().parent

datas = collect_data_files("flask") + collect_data_files("ortools")
binaries = collect_dynamic_libs("ortools")
expat_library = os.environ.get("UOH_EXPAT_LIBRARY")
if expat_library:
    binaries.append((expat_library, "."))
hiddenimports = ["ortools.linear_solver.pywraplp"]

analysis = Analysis(
    [str(root / "packaging" / "backend_runner.py")],
    pathex=[str(root)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=1,
)
pyz = PYZ(analysis.pure)
exe = EXE(
    pyz,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="uoh-rutas-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
)
collect = COLLECT(
    exe,
    analysis.binaries,
    analysis.datas,
    strip=False,
    upx=False,
    name="uoh-rutas-backend",
)
