@echo off
rem One-click release to the public repo (swang-song/worktime).
rem Squashes the current tree into a single parentless commit and force-pushes
rem it to the "release" remote, so the public repo always shows exactly one
rem clean commit. Day-to-day history stays in the private "dev" remote.
setlocal
cd /d "%~dp0"
set "PATH=D:\IdleTasks\_web-tools\node;D:\IdleTasks\_web-tools\gh;%PATH%"

rem Refuse to publish uncommitted work.
for /f "delims=" %%s in ('git status --porcelain') do (
    echo [publish] Working tree not clean - commit your changes first.
    exit /b 1
)

echo [publish] Running tests...
call npm test -- --run
if errorlevel 1 (
    echo [publish] Tests failed - not publishing.
    exit /b 1
)

for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "TODAY=%%d"

rem Single parentless commit containing the current tree. The caret must be
rem inside quotes or cmd's for/f eats it and git sees "HEAD{tree}".
set "RELEASE_SHA="
for /f %%c in ('git commit-tree "HEAD^{tree}" -m "Release %TODAY%"') do set "RELEASE_SHA=%%c"
if not defined RELEASE_SHA (
    echo [publish] Failed to create release commit - not pushing.
    exit /b 1
)

echo [publish] Pushing release commit %RELEASE_SHA% ...
git push --force release %RELEASE_SHA%:refs/heads/main
if errorlevel 1 (
    echo [publish] Push failed.
    exit /b 1
)

echo.
echo [publish] Done. GitHub Actions is now building and deploying.
echo [publish] Live in ~1 minute at: https://swang-song.github.io/worktime/
endlocal
