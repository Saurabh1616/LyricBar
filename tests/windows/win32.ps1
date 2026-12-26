# Small Win32 helpers for the end-to-end test. Prints JSON.
param([string]$Action, [string]$Arg)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  public static IntPtr Find(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { var s = new StringBuilder(256); GetWindowText(h, s, 256); if (s.ToString() == title) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
}
'@
[W]::SetProcessDPIAware() | Out-Null
switch ($Action) {
  'window' {
    $h = [W]::Find($Arg)
    if ($h -eq [IntPtr]::Zero) { 'null'; break }
    $ex = [W]::GetWindowLongPtr($h, -20).ToInt64()
    $r = New-Object W+R; [W]::GetWindowRect($h, [ref]$r) | Out-Null
    @{ visible = [W]::IsWindowVisible($h); topmost = [bool]($ex -band 0x8); transparent = [bool]($ex -band 0x20); noActivate = [bool]($ex -band 0x08000000)
       foreground = ([W]::GetForegroundWindow() -eq $h); x = $r.l; y = $r.t; width = $r.r - $r.l; height = $r.b - $r.t } | ConvertTo-Json -Compress
  }
  'close' { [W]::PostMessage([W]::Find($Arg), 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; 'true' }
  'keys' {
    $codes = $Arg -split ',' | ForEach-Object { [byte]$_ }
    foreach ($c in $codes) { [W]::keybd_event($c, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 30 }
    [array]::Reverse($codes)
    foreach ($c in $codes) { [W]::keybd_event($c, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 30 }
    'true'
  }
  'screen' {
    $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $i = New-Object Drawing.Bitmap $b.Width, $b.Height
    $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save($Arg); 'true'
  }
  'usage' {
    # LyricBar plus the WebView2 processes it started.
    $all = Get-CimInstance Win32_Process
    $ids = @($all | Where-Object Name -eq 'lyricbar.exe' | ForEach-Object ProcessId)
    do { $n = $ids.Count; $ids = @($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId) | Select-Object -Unique) } while ($ids.Count -gt $n)
    $sum = { (Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object CPU -Sum).Sum }
    $a = & $sum; Start-Sleep -Seconds 12; $z = & $sum
    $mem = (Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum
    @{ processes = $ids.Count; privateMB = [math]::Round($mem / 1MB); cpuPercentOfOneCore = [math]::Round(($z - $a) / 12 * 100, 2) } | ConvertTo-Json -Compress
  }
}
