using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Row = System.Collections.Generic.Dictionary<string, object>;

internal sealed class Vault : IDisposable {
    internal const int PortableLimit = 30000000;
    // The portable file is already encrypted by WebCrypto. Never truncate a
    // previous export if the new payload cannot be written in full.
    public static void WritePortable(string path,string payload) {
        if(!String.Equals(Path.GetExtension(path),".balance",StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Укажите расширение .balance.");
        if(String.IsNullOrEmpty(payload) || Encoding.UTF8.GetByteCount(payload)>PortableLimit)
            throw new InvalidDataException("Размер копии должен быть от 1 байта до 30 МБ.");
        var box=new JavaScriptSerializer {MaxJsonLength=PortableLimit}.Deserialize<Row>(payload);
        if(box==null || !Object.Equals(box["format"],"balance-v1") ||
           Convert.FromBase64String((string)box["salt"]).Length!=16 ||
           Convert.FromBase64String((string)box["iv"]).Length!=12 ||
           Convert.FromBase64String((string)box["data"]).Length<=16)
            throw new InvalidDataException("Недопустимый формат переносимой копии.");
        var temp=Path.Combine(Path.GetDirectoryName(Path.GetFullPath(path)),Guid.NewGuid().ToString("N")+".tmp");
        try {
            var bytes=Encoding.UTF8.GetBytes(payload);
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                output.Write(bytes,0,bytes.Length);
                output.Flush(true);
            }
            if(!File.ReadAllBytes(temp).SequenceEqual(bytes))throw new IOException("Ошибка проверки копии.");
            if(File.Exists(path))File.Replace(temp,path,null);
            else File.Move(temp,path);
        } finally {if(File.Exists(temp))File.Delete(temp);}
    }
    readonly string file,folder,history;
    static readonly byte[] magic=Encoding.ASCII.GetBytes("BALANCE-WIN-1\n");
    static readonly byte[] old=Encoding.ASCII.GetBytes("SQLite format 3\0");
    // Every snapshot carries its own profile salt. DPAPI authenticates and
    // encrypts the database with mandatory additional entropy for private slots.
    static readonly byte[] privateMagic=Encoding.ASCII.GetBytes("BALANCE-PRIVATE-1\n");
    const int SaltBytes=16;
    byte[] entropy;
    byte[] header=magic;
    public bool IsPrivate { get {return entropy!=null;} }
    public void Dispose(){
        if(entropy!=null)Array.Clear(entropy,0,entropy.Length);
    }
    static byte[] ReadHeader(string path){
        using(var reader=new BinaryReader(File.OpenRead(path)))
            return reader.ReadBytes(privateMagic.Length+SaltBytes);
    }
    public static bool NeedsPassword(string path){
        if(File.Exists(path+".private"))return true;
        if(File.Exists(path)&&ReadHeader(path).Take(privateMagic.Length).SequenceEqual(privateMagic))return true;
        var backups=Path.Combine(Path.GetDirectoryName(path),"backups");
        return Directory.Exists(backups)&&Directory.EnumerateFiles(backups,"auto-*.dbx").Any(p=>
            ReadHeader(p).Take(privateMagic.Length).SequenceEqual(privateMagic));
    }
    void Derive(string password,byte[] salt){
        if(String.IsNullOrWhiteSpace(password)||password.Length<12||password.Length>256)
            throw new InvalidDataException("Длина пароля от 12 до 256 символов.");
        using(var kdf=new Rfc2898DeriveBytes(password,salt,600000,HashAlgorithmName.SHA256))
            entropy=kdf.GetBytes(32);
        header=privateMagic.Concat(salt).ToArray();
    }
    byte[] Seal(byte[] image) {
        return header.Concat(ProtectedData.Protect(image,entropy,DataProtectionScope.CurrentUser)).ToArray();
    }
    byte[] Open(byte[] data) {
        if(!data.Take(header.Length).SequenceEqual(header)) throw new InvalidDataException("Неверный формат хранилища или профиль.");
        return ProtectedData.Unprotect(data.Skip(header.Length).ToArray(),entropy,DataProtectionScope.CurrentUser);
    }
    FileStream Lock() {return new FileStream(file+".lock", FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None,1,FileOptions.DeleteOnClose);}
    public Vault(string path):this(path,null,false,null,null) {}
    public static Vault CreatePrivate(string path,string password,Row snapshot=null) {
        return new Vault(path,password,true,snapshot,null);
    }
    public static Vault Unlock(string path,string password,string copy=null) {
        if(password==null)throw new ArgumentNullException("password");
        return new Vault(path,password,false,null,copy);
    }
    Vault(string path,string password,bool create,Row snapshot,string copy) {
        file=path; folder=Path.GetDirectoryName(file);history=Path.Combine(folder,"backups");
        Directory.CreateDirectory(history);
        using(Lock()){
            var empty=!File.Exists(file)&&List().Length==0&&!File.Exists(file+".private");
            if(create){
                if(!empty)throw new InvalidOperationException("Профиль занят. Выберите другой номер.");
                var salt=new byte[SaltBytes];
                using(var rng=RandomNumberGenerator.Create())rng.GetBytes(salt);
                Derive(password,salt);
            }else if(password!=null){
                if(copy!=null&&!List().Contains(copy))throw new InvalidDataException("Выберите локальную копию.");
                var source=copy==null?file:Path.Combine(history,copy);
                var prefix=ReadHeader(source);
                if(prefix.Length!=privateMagic.Length+SaltBytes||!prefix.Take(privateMagic.Length).SequenceEqual(privateMagic))
                    throw new InvalidDataException("Нужна защищённая база или копия.");
                if(copy!=null&&File.Exists(path+".private")){
                    var marker=ReadHeader(path+".private");
                    if(marker.Length==prefix.Length&&marker.Take(privateMagic.Length).SequenceEqual(privateMagic)&&!marker.SequenceEqual(prefix))
                        throw new InvalidDataException("Копия принадлежит другому профилю.");
                }
                Derive(password,prefix.Skip(privateMagic.Length).ToArray());
                try { Open(File.ReadAllBytes(source)); }
                catch { Dispose();throw; }
                return;
            }else if(NeedsPassword(file)){
                throw new InvalidDataException("Введите пароль профиля.");
            }
            if(empty){
                using(var db=new Ledger(null)){
                    var state=snapshot??new JavaScriptSerializer().Deserialize<Row>("{\"version\":2,\"opening\":0,\"limit\":0,\"reserve\":0,\"accounts\":[],\"records\":[]}");
                    if(snapshot==null)state["openingTime"]=DateTime.Now.ToString("yyyy-MM-dd'T'HH:mm",System.Globalization.CultureInfo.InvariantCulture);
                    db.Save(state,0);Write(db.Snapshot(),true);
                    // This marker also prevents --verify or a normal launch from
                    // initializing a blank slot after a missing database.
                    if(create)File.WriteAllBytes(file+".private",header);
                }
            } else if(File.Exists(file)){
                var image=File.ReadAllBytes(file);
                if(image.Take(old.Length).SequenceEqual(old)){
                    using(var db=new Ledger(image)) db.Load();
                    Write(image,true);
                }
            }
        }
    }
    public string[] List() {return Directory.GetFiles(history,"auto-*.dbx").Select(Path.GetFileName).OrderByDescending(x=>x).ToArray();}
    string CopyName() {
        return Path.Combine(history,"auto-"+DateTime.Now.ToString("yyyyMMdd-HHmmss-fffffff",System.Globalization.CultureInfo.InvariantCulture)
            +"-"+Guid.NewGuid().ToString("N")+".dbx");
    }
    void Write(byte[] image,bool first) {
        var temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            var bytes=Seal(image);
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                output.Write(bytes,0,bytes.Length);
                output.Flush(true);
            }
            if(!Open(File.ReadAllBytes(temp)).SequenceEqual(image))throw new Exception("Ошибка проверки записи.");
            if(first) File.Copy(temp,CopyName());
            if(File.Exists(file)) File.Replace(temp,file,first?null:CopyName());
            else File.Move(temp,file);
            try {foreach(var name in List().Skip(30)) File.Delete(Path.Combine(history,name));} catch(IOException){} catch(UnauthorizedAccessException){}
        } finally {if(File.Exists(temp))File.Delete(temp);}
    }
    public Row Load(string name=null) {
        using(Lock()){
            if(name!=null&&!List().Contains(name))throw new Exception("Копия не найдена.");
            using(var db=new Ledger(Open(File.ReadAllBytes(name==null?file:Path.Combine(history,name)))))return db.Load();
        }
    }
    public long Save(Row state,long expected) {
        using(Lock()) using(var db=new Ledger(Open(File.ReadAllBytes(file)))){
            long revision=db.Save(state,expected);
            Write(db.Snapshot(),false);
            return revision;
        }
    }
    public void Recover(string name) {
        using(Lock()){
            if(!List().Contains(name))throw new Exception("Выберите локальную копию.");
            var image=Open(File.ReadAllBytes(Path.Combine(history,name)));
            using(var db=new Ledger(image))db.Load();
            if(File.Exists(file))File.Copy(file,file+".damaged-"+Guid.NewGuid().ToString("N"));
            Write(image,true);
        }
    }
}
