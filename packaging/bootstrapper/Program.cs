using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;

internal static class Program
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int MessageBox(IntPtr hWnd, string text, string caption, uint type);

    private static int Main()
    {
        string temp = Path.Combine(Path.GetTempPath(), "StockDisplay-Setup-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(temp);
            using Stream payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")
                ?? throw new InvalidOperationException("The application package is missing.");
            using var zip = new ZipArchive(payload, ZipArchiveMode.Read);
            zip.ExtractToDirectory(temp);

            string installScript = Path.Combine(temp, "install-client.ps1");
            var start = new ProcessStartInfo
            {
                FileName = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                    "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
                Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + installScript + "\"",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using Process process = Process.Start(start) ?? throw new InvalidOperationException("Could not start the installer.");
            process.WaitForExit();
            if (process.ExitCode != 0) throw new InvalidOperationException("Installation did not complete successfully.");
            MessageBox(IntPtr.Zero, "StockDisplay was installed. Open Admin from the Start menu to launch it.", "StockDisplay Setup", 0x40);
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox(IntPtr.Zero, "StockDisplay could not be installed.\n\n" + ex.Message, "StockDisplay Setup", 0x10);
            return 1;
        }
        finally
        {
            try { Directory.Delete(temp, true); } catch { }
        }
    }
}
