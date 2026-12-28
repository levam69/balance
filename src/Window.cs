using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Row = System.Collections.Generic.Dictionary<string, object>;

[assembly: System.Reflection.AssemblyVersion("2.2.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("2.2.0.0")]

internal sealed class BalanceWindow : Form
{
    const string Origin = "https://balance.local";
    const string Home = Origin + "/index.html";
    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill };
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32000000 };
    readonly Vault ledger;
    readonly int profileSlot;
    readonly NotifyIcon tray = new NotifyIcon{ Icon=SystemIcons.Information,Text="Баланс" };

    BalanceWindow(Vault store,int slot)
    {
        ledger = store;
        profileSlot=slot;
        tray.BalloonTipClicked += (o,e) => {WindowState=FormWindowState.Normal; Activate();};
        FormClosed += (o,e) => tray.Dispose();
        Text = "Баланс 2.2.0   /   Профиль " + slot + (store.IsPrivate?"   ·   С паролем":"");
        var screen = Screen.FromPoint(Cursor.Position).WorkingArea;
        MinimumSize = new Size(380, 420);
        Width = Math.Min(1460, screen.Width - 32);
        Height = Math.Min(970, screen.Height - 36);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(browser);
        Shown += StartBrowser;
    }

    async void StartBrowser(object sender, EventArgs args)
    {
        try
        {
#if BALANCE_UI_TEST
            // Elevated Windows runners may ignore the WebView2 environment overrides.
            var profile = Path.Combine(Application.StartupPath, "wv-test");
            var testOptions = new CoreWebView2EnvironmentOptions("--remote-debugging-port=0 --disable-background-networking --disable-gpu --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile, testOptions);
#else
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BalancePortable", "WebCache");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
#endif
            if (IsDisposed) return;
            var options = environment.CreateCoreWebView2ControllerOptions();
            options.IsInPrivateModeEnabled = true;
            await browser.EnsureCoreWebView2Async(environment, options);
            var view = browser.CoreWebView2;
            view.Settings.AreDevToolsEnabled = false;
            view.Settings.AreHostObjectsAllowed = false;
            view.Settings.IsPasswordAutosaveEnabled = false;
            view.Settings.IsGeneralAutofillEnabled = false;
            view.Settings.AreDefaultContextMenusEnabled = false;
            view.SetVirtualHostNameToFolderMapping("balance.local",
                Path.Combine(Application.StartupPath, "app"), CoreWebView2HostResourceAccessKind.Deny);
            view.NavigationStarting += (o, e) => { if (e.Uri != Home) e.Cancel = true; };
            view.NewWindowRequested += (o, e) => e.Handled = true;
            view.PermissionRequested += (o, e) => e.State = CoreWebView2PermissionState.Deny;
            view.WebMessageReceived += Message;
            view.Navigate(Home);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Не удалось запустить окно. Проверьте Microsoft Edge WebView2 Runtime.\n" + ex.Message, Text);
            Close();
        }
    }

    void Message(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (args.Source != Home) return;
        var reply = new Row();
        try
        {
            var raw=args.WebMessageAsJson;
            var request = json.Deserialize<Row>(raw);
            switch (request["action"] as string)
            {
                case "profile":
                    int target=Convert.ToInt32(request["slot"]);
                    if(target<1||target>9)throw new InvalidDataException("Проверьте номер профиля.");
                    if(request.ContainsKey("secure")&&Object.Equals(request["secure"],true)){
                        var path=ProfilePath(target);
                        if(File.Exists(path)||Vault.NeedsPassword(path))throw new InvalidOperationException("Профиль занят. Выберите другой номер.");
                        bool clone=request.ContainsKey("clone")&&Object.Equals(request["clone"],true);
                        var pass=Password(this,target,true,clone);
                        if(pass==null){reply["opened"]=false;break;}
                        using(var created=Vault.CreatePrivate(path,pass,clone?(Row)ledger.Load()["state"]:null))
                            created.Load();
                    }
                    System.Diagnostics.Process.Start(Application.ExecutablePath,"--profile="+target);
                    reply["opened"]=true;
                    break;
                case "lockProfile":
                    BeginInvoke(new Action(Close));
                    break;
                case "load":
                    reply = ledger.Load();
                    reply["slot"]=profileSlot;
                    reply["protectedProfile"]=ledger.IsPrivate;
                    break;
                case "save":
                    var state=(Row)request["state"];
                    // JSON escaping on the return trip can expand non-ASCII and
                    // punctuation. Check a large state before replacing the file.
                    if(raw.Length>4000000){
                        try {
                            json.Serialize(new Row {{"state",state},{"revision",long.MaxValue}});
                        } catch(InvalidOperationException) {
                            throw new InvalidDataException("Слишком большой объём данных для повторного открытия. Изменения не сохранены.");
                        }
                    }
                    reply["revision"] = ledger.Save(state, Convert.ToInt64(request["revision"]));
                    break;
                case "copies":
                    reply["names"]=ledger.List();break;
                case "readCopy":
                    reply=ledger.Load((string)request["name"]);break;
                case "notify":
                    tray.Visible=true;
                    tray.ShowBalloonTip(12000,"Баланс","Есть ближайшие или неподтверждённые платежи. Проверьте календарь.",ToolTipIcon.Info);
                    break;
                case "incomeCsv":
                    using(var report=new SaveFileDialog()){
                        report.Filter="Доходы для Excel (*.csv)|*.csv";
                        report.FileName="Доходы-"+DateTime.Today.ToString("yyyy-MM-dd")+".csv";
                        if(report.ShowDialog(this)==DialogResult.OK){
                            if(!report.FileName.EndsWith(".csv",StringComparison.OrdinalIgnoreCase))throw new Exception("Укажите расширение .csv.");
                            File.WriteAllText(report.FileName,(string)request["payload"],new System.Text.UTF8Encoding(true));
                            reply["saved"]=true;
                        }
                    }
                    break;
                case "calendar":
                    using(var cal=new SaveFileDialog()){
                        cal.Filter="Календарь (*.ics)|*.ics";cal.FileName="Платежи.ics";
                        if(cal.ShowDialog(this)==DialogResult.OK){
                            if(!cal.FileName.EndsWith(".ics",StringComparison.OrdinalIgnoreCase))throw new Exception("Укажите расширение .ics.");
                            File.WriteAllText(cal.FileName,(string)request["payload"]);
                            reply["saved"]=true;
                        }
                    }
                    break;
                case "export":
                    using (var dialog = new SaveFileDialog())
                    {
                        dialog.Filter = "Зашифрованная копия (*.balance)|*.balance";
                        dialog.FileName = "Баланс-" + DateTime.Today.ToString("yyyy-MM-dd") + ".balance";
                        if (dialog.ShowDialog(this) == DialogResult.OK)
                            {
                               Vault.WritePortable(dialog.FileName,(string)request["payload"]);
                               reply["saved"]=true;
                            }
                    }
                    break;
                default: throw new Exception("Неизвестный запрос.");
            }
        }
        catch (Exception ex) { reply["error"] = ex.Message; }
        string response;
        try { response=json.Serialize(reply); }
        catch(InvalidOperationException) {
            response=json.Serialize(new Row {{"error","Не удалось передать данные. Проверьте размер базы и резервную копию."}});
        }
        browser.CoreWebView2.PostWebMessageAsJson(response);
    }

    static string ProfilePath(int slot){
        var directory=Path.Combine(Application.StartupPath,"data");
        if(slot!=1)directory=Path.Combine(directory,"profile-"+slot);
        return Path.Combine(directory,"balance.sqlite");
    }

    // Keep profile passwords in the native host. Neither command-line
    // arguments, the saved profile nor WebView messages ever include them.
    static string Password(IWin32Window owner,int slot,bool create,bool clone=false){
        using(var dialog=new Form()){
            dialog.Text=(create?"Создать профиль ":"Открыть профиль ")+slot;
            dialog.StartPosition=owner==null?FormStartPosition.CenterScreen:FormStartPosition.CenterParent;
            dialog.FormBorderStyle=FormBorderStyle.FixedDialog;
            dialog.MinimizeBox=dialog.MaximizeBox=false;
            dialog.AutoScaleMode=AutoScaleMode.Font;
            dialog.AutoSize=true;
            dialog.AutoSizeMode=AutoSizeMode.GrowAndShrink;
            var group=new FlowLayoutPanel {AutoSize=true,FlowDirection=FlowDirection.TopDown,WrapContents=false,Padding=new Padding(16)};
            dialog.Controls.Add(group);
            var info=create?"Придумайте пароль от 12 символов. Восстановить его нельзя. При первом открытии введите пароль ещё раз."+
                (clone?" Данные скопируются в новый профиль. Исходный профиль и его копии останутся без изменений.":"")
                :"Введите пароль для доступа к базе и её локальным копиям.";
            group.Controls.Add(new Label{Text=info,AutoSize=true,MaximumSize=new Size(400,0),Margin=new Padding(3,3,3,12)});
            var first=new TextBox {UseSystemPasswordChar=true,MaxLength=256,Width=400,AccessibleName="Пароль"};
            var second=new TextBox {UseSystemPasswordChar=true,MaxLength=256,Width=400,AccessibleName="Повторите пароль"};
            group.Controls.Add(first);
            if(create){
                group.Controls.Add(new Label{Text="Повторите пароль",AutoSize=true});
                group.Controls.Add(second);
            }else second.Dispose();
            var buttons=new FlowLayoutPanel {AutoSize=true,WrapContents=false};
            var submit=new Button{Text=create?"Создать":"Открыть",AutoSize=true};
            var cancel=new Button{Text="Отмена",AutoSize=true,DialogResult=DialogResult.Cancel};
            submit.Click+=(o,e)=>{
                if(create&&(first.Text.Length<12||String.IsNullOrWhiteSpace(first.Text))){
                    MessageBox.Show(dialog,"Введите не менее 12 символов.","Пароль");return;
                }
                if(create&&first.Text!=second.Text){
                    MessageBox.Show(dialog,"Введённые пароли различаются.","Пароль");return;
                }
                dialog.DialogResult=DialogResult.OK;
            };
            buttons.Controls.Add(submit);buttons.Controls.Add(cancel);
            group.Controls.Add(buttons);dialog.AcceptButton=submit;dialog.CancelButton=cancel;
            return dialog.ShowDialog(owner)==DialogResult.OK?first.Text:null;
        }
    }

    static Vault OpenPrivate(string path,int slot){
        string copy=null;
        while(true){
            var pass=Password(null,slot,false);
            if(pass==null)return null;
            Vault vault=null;
            try{
                vault=Vault.Unlock(path,pass,copy);
                vault.Load(copy);
            }catch{
                if(vault!=null)vault.Dispose();
                var answer=MessageBox.Show("Неверный пароль, другая учётная запись Windows или повреждённая база. Повторить ввод?\n\n«Нет» откроет выбор защищённой автокопии. Для неё тоже нужен пароль.","Баланс",MessageBoxButtons.YesNoCancel);
                if(answer==DialogResult.Cancel)return null;
                if(answer==DialogResult.No){
                    using(var picker=new OpenFileDialog()){
                        picker.InitialDirectory=Path.Combine(Path.GetDirectoryName(path),"backups");
                        picker.Filter="Автокопия|*.dbx";
                        if(picker.ShowDialog()!=DialogResult.OK)return null;
                        if(!String.Equals(Path.GetDirectoryName(Path.GetFullPath(picker.FileName)),picker.InitialDirectory,StringComparison.OrdinalIgnoreCase))
                            throw new InvalidDataException("Выберите копию из папки этого профиля.");
                        copy=Path.GetFileName(picker.FileName);
                    }
                }
                continue;
            }
            if(copy!=null){
                if(MessageBox.Show("Восстановить профиль из "+copy+"? Исходный файл будет сохранён отдельно.","Баланс",MessageBoxButtons.YesNo)!=DialogResult.Yes){
                    vault.Dispose();return null;
                }
                vault.Recover(copy);
            }
            return vault;
        }
    }

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr context);

    [STAThread]
    static int Main(string[] args)
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            int slot=1;
            foreach(string arg in args) if(arg.StartsWith("--profile=")){
                if(!int.TryParse(arg.Substring(10),out slot)||slot<1||slot>9)return 1;
            }
            var database=ProfilePath(slot);
            var directory=Path.GetDirectoryName(database);
            bool migrate=Array.IndexOf(args,"--verify")>=0;
            if(Vault.NeedsPassword(database)){
                if(migrate)return 1;
                using(var unlocked=OpenPrivate(database,slot)){
                    if(unlocked==null)return 0;
                    using(var window=new BalanceWindow(unlocked,slot)) Application.Run(window);
                }
                return 0;
            }
            var store=new Vault(database);
            try {store.Load();}
            catch {
                if(migrate)throw;
                if(MessageBox.Show("Не удалось открыть базу для текущего пользователя Windows. Выбрать локальную автокопию для восстановления? Исходный файл будет сохранён.", "Баланс",MessageBoxButtons.YesNo)!=DialogResult.Yes)return 1;
                using(var dialog=new OpenFileDialog()){
                    dialog.InitialDirectory=Path.Combine(directory,"backups");
                    dialog.Filter="Автокопия|*.dbx";
                    if(dialog.ShowDialog()!=DialogResult.OK)return 1;
                    if(!String.Equals(Path.GetDirectoryName(Path.GetFullPath(dialog.FileName)),dialog.InitialDirectory,StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Выберите автокопию в папке data\\backups рядом с приложением.");
                    store.Recover(Path.GetFileName(dialog.FileName));
                }
            }
            if(!migrate)using (var app = new BalanceWindow(store,slot)) Application.Run(app);
            return 0;
        }
        catch (Exception ex) { if(Array.IndexOf(args,"--verify")<0)MessageBox.Show(ex.Message, "Баланс");return 1; }
    }
}
