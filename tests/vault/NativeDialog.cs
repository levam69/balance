// Test-only WinForms UI automation. Never select any window outside the
// disposable tests/ui/run-* host that contains this helper executable.
using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Windows.Automation;

static class NativeDialog {
    static int Main(string[] args){
        var dir=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
        if(!dir.Name.StartsWith("run-")||dir.Parent.Name!="ui"||dir.Parent.Parent.Name!="tests")return 2;
        var path=Path.Combine(dir.FullName,"Balance.exe");
        var create=args[0]=="create";
        var action=create?"Создать":"Открыть";
        var pass=Console.ReadLine();
        for(int i=0;i<100;i++){
            foreach(var proc in Process.GetProcessesByName("Balance")){
                using(proc){
                    try{ if(!String.Equals(proc.MainModule.FileName,path,StringComparison.OrdinalIgnoreCase))continue; }
                    catch(Exception){continue;}
                    var dialog=AutomationElement.RootElement.FindFirst(TreeScope.Children,new AndCondition(
                        new PropertyCondition(AutomationElement.ProcessIdProperty,proc.Id),
                        new PropertyCondition(AutomationElement.NameProperty,action+" профиль 2")));
                    if(dialog==null)continue;
                    var edits=dialog.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit));
                    if(edits.Count!=(create?2:1))continue;
                    var submit=dialog.FindFirst(TreeScope.Descendants,new AndCondition(
                        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button),
                        new PropertyCondition(AutomationElement.NameProperty,args[0]=="cancel"?"Отмена":action)));
                    if(submit==null)continue;
                    foreach(AutomationElement edit in edits){
                        if(!edit.Current.IsPassword)return 3;
                        if(args[0]!="cancel")((ValuePattern)edit.GetCurrentPattern(ValuePattern.Pattern)).SetValue(pass);
                    }
                    ((InvokePattern)submit.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                    Console.Write(proc.Id);
                    return 0;
                }
            }
            Thread.Sleep(120);
        }
        return 1;
    }
}
