[CmdletBinding()]
param([string]$SdkPackage, [string]$OutputDirectory = 'dist\Balance')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = '1.0.4402.50'
$expected = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler)) { throw 'Windows x64 and .NET Framework 4.8 are required.' }
$dest = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
if ((Test-Path -LiteralPath $dest) -and (Get-ChildItem -LiteralPath $dest -Force)) {
    throw 'Build requires an empty output folder. Use -OutputDirectory to choose another folder.'
}
if (!$SdkPackage) {
    $file = "microsoft.web.webview2.$version.nupkg"
    $cache = [IO.Directory]::CreateDirectory((Join-Path $root '.cache'))
    $SdkPackage = Join-Path $cache.FullName $file
    if (!(Test-Path -LiteralPath $SdkPackage)) {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $tmp = "$SdkPackage.$([guid]::NewGuid()).download"
        Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$file" -OutFile $tmp
        if ((Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash -ne $expected) { throw 'Untrusted SDK download.' }
        Move-Item -LiteralPath $tmp -Destination $SdkPackage
    }
}
if ((Get-FileHash -LiteralPath $SdkPackage -Algorithm SHA256).Hash -ne $expected) {
    throw 'WebView2 SDK SHA256 mismatch. Supply a verified package using -SdkPackage.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$package = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $SdkPackage).Path)
try {
    [void][IO.Directory]::CreateDirectory($dest)
    foreach ($entry in @('lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','build/native/x64/WebView2Loader.dll')) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($package.GetEntry($entry),(Join-Path $dest ([IO.Path]::GetFileName($entry))))
    }
} finally { $package.Dispose() }
Push-Location -LiteralPath $dest
try {
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /out:Balance.exe /r:System.Security.dll /r:System.Web.Extensions.dll /r:Microsoft.Web.WebView2.Core.dll /r:Microsoft.Web.WebView2.WinForms.dll "$PSScriptRoot\Ledger.cs" "$PSScriptRoot\Window.cs" "$PSScriptRoot\Vault.cs"
    if ($LASTEXITCODE -ne 0) { throw "Build failed" }
    [void][IO.Directory]::CreateDirectory((Join-Path $dest 'app'))
    Get-ChildItem -LiteralPath (Join-Path $root 'app') -File | Where-Object { $_.Extension -in '.js','.html','.css' } | Copy-Item -Destination (Join-Path $dest 'app')
    foreach ($f in @('README.txt','CHANGELOG.md','LICENSE.txt','NOTICE.txt','LICENSE-WebView2.txt')) {
        Copy-Item -LiteralPath (Join-Path $root $f) -Destination $dest
    }
    Write-Output "Built $dest"
} finally { Pop-Location }
