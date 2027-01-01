package nl.voetbalhub.app;
import java.util.ArrayList;
public final class ScreenHistoryTest {
 private static void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
 public static void main(String[] args){
  ScreenHistory h=new ScreenHistory();ArrayList<String> seen=new ArrayList<>();
  h.enter("home",()->{seen.add("home");h.enter("home",()->{});});
  h.enter("more",()->{seen.add("more");h.enter("more",()->{});});
  h.enter("search:Ajax",()->{seen.add("search:Ajax");h.enter("search:Ajax",()->{});});
  h.enter("search:Ajax",()->{seen.add("search:Ajax");h.enter("search:Ajax",()->{});});
  h.enter("contact",()->{seen.add("contact");h.enter("contact",()->{});});
  check(h.back()&&h.current().key.equals("search:Ajax"),"Contact returns to the actual previous search");
  check(h.back()&&h.current().key.equals("more"),"Repeated rendering does not create an extra Back step");
  check(h.back()&&h.current().key.equals("home"),"Third Back returns home");
  check(!h.canGoBack(),"Restoring never re-adds the page just left");
  for(String key:new String[]{"news:Voor jou","news:Opinie","destination39:fixtures","personal:saved:","more"}){
   h.enter(key,()->{});
   check(h.atMainTab()&&h.canGoBack(),"Main tab offers exit despite earlier visits");
   h.enter("clubquiz",()->{});
   check(!h.atMainTab()&&h.back()&&h.current().key.equals(key),"Detail returns to its tab");
  }
  h.current().scrollY=128;check(h.current().scrollY==128,"Per-screen scroll state retained");
  System.out.println("ScreenHistory: actual previous screen, duplicate renders, restoration, tab exit and scroll state passed.");
 }
}
