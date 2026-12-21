package main
import("testing";"os")
func TestXML(t *testing.T){
 f,e:=os.Open(os.Getenv("FLEET_SAMPLE"));if e!=nil{t.Skip()};defer f.Close()
 p,e:=parse(f);if e!=nil||len(p)!=6957||p[0][0]!="A-001"{t.Fatal(len(p),e)}
}
