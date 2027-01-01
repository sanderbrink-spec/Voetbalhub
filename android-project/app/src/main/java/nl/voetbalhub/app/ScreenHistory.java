package nl.voetbalhub.app;
import java.util.ArrayDeque;
/** Actual screen visits. Rendering the same screen never creates another Back step. */
public final class ScreenHistory {
 public static final class Entry {public final String key;public Runnable restore;public int scrollY;Entry(String key,Runnable restore){this.key=key;this.restore=restore;}}
 private final ArrayDeque<Entry> previous=new ArrayDeque<>();private Entry current;private boolean restoring;
 public Entry current(){return current;}public boolean isRestoring(){return restoring;}
 public void enter(String key,Runnable restore){if(restoring)return;if(current!=null&&current.key.equals(key)){current.restore=restore;return;}if(current!=null)previous.addLast(current);while(previous.size()>40)previous.removeFirst();current=new Entry(key,restore);}
 public boolean canGoBack(){return !previous.isEmpty();}
 public boolean back(){if(previous.isEmpty())return false;current=previous.removeLast();restoring=true;try{current.restore.run();}finally{restoring=false;}return true;}
 public boolean atMainTab(){
  if(current==null)return true;
  String key=current.key;
  return key.startsWith("news:") || key.equals("more") || key.equals("personal:saved:") || key.equals("destination39:fixtures");
 }
}
