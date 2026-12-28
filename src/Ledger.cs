using System;
using System.Collections;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Row = System.Collections.Generic.Dictionary<string, object>;

// UTF-16 calls avoid code-page conversion for Cyrillic paths and merchant names.
internal sealed class Ledger : IDisposable
{
    const string Library = "winsqlite3.dll";
    const int RowReady = 100, Done = 101;
    IntPtr db;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32000000 };

    [DllImport(Library, CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int sqlite3_open16(string file, out IntPtr database);
    [DllImport(Library)] static extern int sqlite3_close(IntPtr database);
    [DllImport(Library)] static extern IntPtr sqlite3_errmsg16(IntPtr database);
    [DllImport(Library, CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int sqlite3_prepare16_v2(IntPtr db, string sql, int bytes, out IntPtr stmt, IntPtr tail);
    [DllImport(Library, CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int sqlite3_bind_text16(IntPtr stmt, int index, string value, int bytes, IntPtr destructor);
    [DllImport(Library)] static extern int sqlite3_bind_null(IntPtr stmt, int index);
    [DllImport(Library)] static extern int sqlite3_bind_int64(IntPtr stmt, int index, long value);
    [DllImport(Library)] static extern int sqlite3_step(IntPtr stmt);
    [DllImport(Library)] static extern int sqlite3_reset(IntPtr stmt);
    [DllImport(Library)] static extern int sqlite3_finalize(IntPtr stmt);
    [DllImport(Library)] static extern int sqlite3_column_count(IntPtr stmt);
    [DllImport(Library)] static extern IntPtr sqlite3_column_name16(IntPtr stmt, int column);
    [DllImport(Library)] static extern int sqlite3_column_type(IntPtr stmt, int column);
    [DllImport(Library)] static extern IntPtr sqlite3_column_text16(IntPtr stmt, int column);
    [DllImport(Library)] static extern long sqlite3_column_int64(IntPtr stmt, int column);

    [DllImport(Library, CharSet = CharSet.Ansi, ExactSpelling = true)]
    static extern int sqlite3_deserialize(IntPtr db, string schema, IntPtr bytes, long size, long capacity, uint flags);
    [DllImport(Library, CharSet = CharSet.Ansi, ExactSpelling = true)]
    static extern IntPtr sqlite3_serialize(IntPtr db, string schema, out long size, uint flags);
    [DllImport(Library)] static extern IntPtr sqlite3_malloc64(long size);
    [DllImport(Library)] static extern void sqlite3_free(IntPtr ptr);

    public byte[] Snapshot()
    {
        long size;
        var ptr = sqlite3_serialize(db,"main",out size,0);
        if (ptr==IntPtr.Zero) throw new Exception("Ошибка создания снимка SQLite.");
        try {
            var bytes = new byte[checked((int)size)];
            Marshal.Copy(ptr,bytes,0,bytes.Length);
            return bytes;
        } finally { sqlite3_free(ptr); }
    }

    public Ledger(byte[] image)
    {
        try { Initialize(image); }
        catch { Dispose(); throw; }
    }

    void Initialize(byte[] image)
    {
        Check(sqlite3_open16(":memory:",out db));
        Execute("PRAGMA temp_store=MEMORY");
        Execute("PRAGMA trusted_schema=OFF");
        Execute("PRAGMA secure_delete=ON");
        if (image!=null) {
            var p=sqlite3_malloc64(image.Length);
            if(p==IntPtr.Zero) throw new OutOfMemoryException();
            Marshal.Copy(image,0,p,image.Length);
            Check(sqlite3_deserialize(db,"main",p,image.Length,image.Length,3));
            var check=Query("PRAGMA quick_check(1)");
            if (check.Count!=1 || (string)check[0]["quick_check"]!="ok" || Query("PRAGMA foreign_key_check").Count!=0)
                throw new Exception("Ошибка проверки SQLite.");
        }
        Execute("PRAGMA foreign_keys=ON");
        Execute("PRAGMA synchronous=FULL");
        Execute("PRAGMA busy_timeout=3000");
        var version = (long)Query("PRAGMA user_version")[0]["user_version"];
        if (version > 2) throw new Exception("Обновите приложение для этой версии базы.");
        if (version == 2) return;
        if (version==0 && image!=null) throw new Exception("Неизвестная версия данных SQLite.");
        Execute("BEGIN IMMEDIATE");
        try
        {
            if(version==1){
                Execute("ALTER TABLE operations RENAME TO old_operations");
                Execute("ALTER TABLE accounts RENAME TO old_accounts");
                Execute("DROP INDEX IF EXISTS byAccount");
            }
            else Execute("CREATE TABLE profile (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, settings TEXT NOT NULL)");
            Execute(@"CREATE TABLE accounts (
                id TEXT PRIMARY KEY NOT NULL, source TEXT NOT NULL, mask TEXT NOT NULL,
                owner TEXT NOT NULL CHECK(owner IN ('me','partner','shared') OR owner GLOB 'member[1-8]'), alias TEXT NOT NULL,
                UNIQUE(source, mask))");
            Execute(@"CREATE TABLE operations (
                id TEXT PRIMARY KEY NOT NULL, date TEXT NOT NULL, type TEXT NOT NULL,
                name TEXT NOT NULL, category TEXT, comment TEXT, owner TEXT NOT NULL,
                accountId TEXT REFERENCES accounts(id), ownerOverride INTEGER NOT NULL,
                plan INTEGER NOT NULL CHECK(plan>=0), fact INTEGER CHECK(fact>=0),
                bank TEXT UNIQUE, posted TEXT, history INTEGER NOT NULL,
                originalCategory TEXT, CHECK(owner IN ('me','partner','shared') OR owner GLOB 'member[1-8]'),
                CHECK(type IN ('expense','extra','income','loan')))");
            Execute("CREATE INDEX byAccount ON operations(accountId,date)");
            if(version==1){
                Execute("INSERT INTO accounts SELECT * FROM old_accounts");
                Execute("INSERT INTO operations SELECT * FROM old_operations");
                Execute("DROP TABLE old_operations");
                Execute("DROP TABLE old_accounts");
            }
            Execute("PRAGMA user_version=2");
            Execute("COMMIT");
        }
        catch { Execute("ROLLBACK"); throw; }
    }

    void Check(int code)
    {
        if (code != 0) throw new Exception(db == IntPtr.Zero ? "Нет доступа к базе." :
            Marshal.PtrToStringUni(sqlite3_errmsg16(db)));
    }

    IntPtr Prepare(string sql)
    {
        IntPtr stmt;
        Check(sqlite3_prepare16_v2(db, sql, -1, out stmt, IntPtr.Zero));
        return stmt;
    }

    void Bind(IntPtr stmt, int index, object value)
    {
        if (value == null) Check(sqlite3_bind_null(stmt, index));
        else if (value is string)
        {
            string s = (string)value;
            Check(sqlite3_bind_text16(stmt, index, s, s.Length * 2, new IntPtr(-1)));
        }
        else Check(sqlite3_bind_int64(stmt, index, Convert.ToInt64(value)));
    }

    void Execute(string sql, params object[] args)
    {
        var stmt = Prepare(sql);
        try
        {
            for (int j = 0; j < args.Length; j++) Bind(stmt, j + 1, args[j]);
            int rc;
            do { rc = sqlite3_step(stmt); } while (rc == RowReady);
            if (rc != Done) Check(rc);
        }
        finally { sqlite3_finalize(stmt); }
    }

    List<Row> Query(string sql)
    {
        var rows = new List<Row>();
        var stmt = Prepare(sql);
        try
        {
            int rc;
            while ((rc = sqlite3_step(stmt)) == RowReady)
            {
                var item = new Row();
                for (int j = 0; j < sqlite3_column_count(stmt); j++)
                {
                    string key = Marshal.PtrToStringUni(sqlite3_column_name16(stmt, j));
                    int kind = sqlite3_column_type(stmt, j);
                    if (kind == 5) { if (key == "fact") item[key] = null; continue; }
                    if (kind == 1)
                    {
                        long number = sqlite3_column_int64(stmt, j);
                        if (key == "history" || key == "ownerOverride") item[key] = number != 0;
                        else item[key] = number;
                    }
                    else item[key] = Marshal.PtrToStringUni(sqlite3_column_text16(stmt, j));
                }
                rows.Add(item);
            }
            if (rc != Done) Check(rc);
        }
        finally { sqlite3_finalize(stmt); }
        return rows;
    }

    // Only application-defined table and column lists are used to prepare SQL.
    void InsertRows(string table, string columns, IEnumerable items)
    {
        var fields = columns.Split(',');
        var markers = Array.ConvertAll(fields, f => "?");
        var stmt = Prepare("INSERT INTO " + table + " (" + columns + ") VALUES (" + String.Join(",", markers) + ")");
        try
        {
            foreach (Row item in items)
            {
                for (int i = 0; i < fields.Length; i++)
                {
                    object value;
                    item.TryGetValue(fields[i], out value);
                    Bind(stmt, i + 1, value);
                }
                int rc = sqlite3_step(stmt);
                if (rc != Done) Check(rc);
                Check(sqlite3_reset(stmt));
            }
        }
        finally { sqlite3_finalize(stmt); }
    }

    public Row Load()
    {
        var profiles = Query("SELECT settings,revision FROM profile");
        if (profiles.Count != 1) throw new Exception("Профиль отсутствует. Проверьте папку data.");
        var state = json.Deserialize<Row>((string)profiles[0]["settings"]);
        state["records"] = Query("SELECT * FROM operations ORDER BY rowid");
        state["accounts"] = Query("SELECT * FROM accounts ORDER BY rowid");
        return new Row { {"revision", profiles[0]["revision"]}, {"state", state} };
    }

    public long Save(Row state, long expected)
    {
        var accounts = (IEnumerable)state["accounts"];
        var records = (IEnumerable)state["records"];
        state = new Row(state);
        state.Remove("accounts");
        state.Remove("records");
        Execute("BEGIN IMMEDIATE");
        try
        {
            long revision = (long)Query("SELECT COALESCE(MAX(revision),0) AS rev FROM profile")[0]["rev"];
            if (revision != expected) throw new Exception("База изменилась. Перезапустите приложение.");
            Execute("DELETE FROM operations");
            Execute("DELETE FROM accounts");
            InsertRows("accounts", "id,source,mask,owner,alias", accounts);
            InsertRows("operations", "id,date,type,name,category,comment,owner,accountId,ownerOverride,plan,fact,bank,posted,history,originalCategory", records);
            Execute("INSERT OR REPLACE INTO profile VALUES(1,?,?)", revision + 1, json.Serialize(state));
            Execute("COMMIT");
            return revision + 1;
        }
        catch { Execute("ROLLBACK"); throw; }
    }

    public void Dispose()
    {
        if (db != IntPtr.Zero) sqlite3_close(db);
        db = IntPtr.Zero;
    }
}
