// Production Vault and Ledger are linked directly. Never open the installed database.
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;
using Row=System.Collections.Generic.Dictionary<string,object>;

static class Fixture {
    static void Check(bool success,string error) { if(!success)throw new Exception(error); }
    static void Reject(Action work) {
        try {work();}catch(Exception){return;}
        throw new Exception("Expected the operation to fail.");
    }
    static void CheckPrivate(string dir,Row data,JavaScriptSerializer json){
        var pw=Guid.NewGuid().ToString("N");
        var path=Path.Combine(dir,"private","balance.sqlite");
        var other=Path.Combine(dir,"other","balance.sqlite");
        Reject(()=>Vault.CreatePrivate(path,"123",data));
        using(var original=Vault.CreatePrivate(path,pw,data)){
            Check(original.IsPrivate&&Vault.NeedsPassword(path),"No profile protection");
            var before=File.ReadAllBytes(path);
            Reject(()=>Vault.CreatePrivate(path,pw,data));
            Reject(()=>new Vault(path));
            Reject(()=>Vault.Unlock(path,pw+"x"));
            Check(File.ReadAllBytes(path).SequenceEqual(before),"Rejected launch changed current file");
            original.Save(data,1);
            using(var loaded=Vault.Unlock(path,pw)){
                var recovered=loaded.Load();
                Check((long)recovered["revision"]==2,"Private profile revision mismatch");
                Check(json.Serialize(recovered["state"]).Contains("purchase"),"Missing cloned records");
                foreach(var name in loaded.List()){
                    Check((long)loaded.Load(name)["revision"]==1,"Backup not protected");
                }
                var copy=loaded.List().First();
                Reject(()=>Vault.Unlock(path,pw+"x",copy));
                using(var independent=Vault.CreatePrivate(other,pw)){
                    Check(!json.Serialize(independent.Load()).Contains("purchase"),"Private profiles mixed");
                    var target=Path.Combine(dir,"other","backups",copy);
                    File.Copy(Path.Combine(dir,"private","backups",copy),target);
                    Reject(()=>independent.Load(copy));
                    Reject(()=>Vault.Unlock(other,pw,copy));
                }
                var damaged=File.ReadAllBytes(path);
                damaged[damaged.Length-1]^=1;
                File.WriteAllBytes(path,damaged);
                Reject(()=>Vault.Unlock(path,pw));
                using(var restore=Vault.Unlock(path,pw,copy))restore.Recover(copy);
                using(var restored=Vault.Unlock(path,pw))
                    Check((long)restored.Load()["revision"]==1,"Protected recovery failed");
            }
        }
        var missing=Path.Combine(dir,"private","missing.sqlite");
        File.Move(path,missing);
        Reject(()=>new Vault(path));
        Check(!File.Exists(path),"Created a new database in a protected profile");
    }
    static void Main(string[] args) {
        Console.InputEncoding=new UTF8Encoding(false);
        Console.OutputEncoding=new UTF8Encoding(false);
        var dir=AppDomain.CurrentDomain.BaseDirectory;
        string input=Console.In.ReadToEnd();
        var json=new JavaScriptSerializer {MaxJsonLength=32000000};
        if(args[0]=="portable"){
            var path=Path.Combine(dir,"export.balance");
            Vault.WritePortable(path,input);
            Vault.WritePortable(path,input);
            Reject(()=>Vault.WritePortable(path,new string('X',Vault.PortableLimit+1)));
            Reject(()=>Vault.WritePortable(path,"{}"));
            Reject(()=>Vault.WritePortable(path+".json",input));
            Check(File.ReadAllText(path)==input,"Prior export damaged.");
            Check(Directory.GetFiles(dir,"*.tmp").Length==0,"Temporary files retained.");
            return;
        }
        if(args[0]!="source" && args[0]!="destination")throw new Exception("Unknown fixture");
        var profile=Path.Combine(dir,args[0]);
        if(Directory.Exists(profile))throw new Exception("Only fresh temporary profiles are supported.");
        var file=Path.Combine(profile,"fixture.sqlite");
        var vault=new Vault(file);
        var data=json.Deserialize<Row>(input);
        if(args[0]=="source")CheckPrivate(dir,data,json);
        // Exercise the migration on a populated, isolated SQLite image.
        byte[] image;
        using(var db=new Ledger(null)){db.Save(data,0);image=db.Snapshot();}
        image[63]=1; // SQLite header user_version (big endian)
        using(var migrated=new Ledger(image)){
            var payload=migrated.Load();
            Check((long)payload["revision"]==1,"Migration revision");
            Check(migrated.Snapshot()[63]==2,"Migration version");
            var snapshot=(Row)payload["state"];
            Check(json.Serialize(snapshot["records"]).Contains("purchase"),"Migration lost operations");
            Check(migrated.Save(snapshot,1)==2,"Migration save");
        }
        var revision=(long)vault.Load()["revision"];
        var saved=vault.Save(data,revision);
        Reject(()=>vault.Save(data,revision)); // stale writer must not overwrite
        Reject(()=>vault.Load("..\\fixture.sqlite"));
        var actual=new Vault(file).Load();
        Check((long)actual["revision"]==saved,"Revision mismatch");
        var previous=File.ReadAllBytes(file);
        Check(Encoding.ASCII.GetString(previous,0,13)=="BALANCE-WIN-1","Missing DPAPI envelope.");
        var before=vault.List();
        vault.Save(data,saved);
        var backup=vault.List().Except(before).Single();
        Check((long)vault.Load(backup)["revision"]==saved,"Missing previous snapshot.");
        var damaged=File.ReadAllBytes(file);
        damaged[damaged.Length-1]^=1;
        File.WriteAllBytes(file,damaged);
        Reject(()=>vault.Load());
        var backupPath=Path.Combine(profile,"backups",backup);
        var good=File.ReadAllBytes(backupPath);
        File.WriteAllBytes(backupPath,damaged);
        Reject(()=>vault.Recover(backup));
        Check(File.ReadAllBytes(file).SequenceEqual(damaged),"Failed recovery changed current file.");
        File.WriteAllBytes(backupPath,good);
        vault.Recover(backup);
        Check(Directory.GetFiles(profile,"*.damaged-*").Length==1,"Damaged file was not preserved.");
        var restored=new Vault(file).Load();
        Check(json.Serialize(restored)==json.Serialize(actual),"Local recovery changed data.");
        Console.Write(json.Serialize(restored["state"]));
    }
}
