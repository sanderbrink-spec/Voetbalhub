package nl.voetbalhub.app;
import android.app.Activity;
import android.view.View;
import android.widget.*;
import org.json.*;
import java.util.*;

/** Updates the article rows in place, without rebuilding the screen or carousel. */
public final class FeedPanel extends LinearLayout implements FeedRepository.Listener {
 private final Activity activity;private final LinearLayout rows;private final TextView status;private final ProgressBar spinner;private final HomeFeatureView.OpenArticle open;private final String category;private final boolean column;private final int startIndex,maxItems;
 private Button retry;
 private Runnable latest,columns;
 FeedPanel magazine(Runnable latest,Runnable columns){
  this.latest=latest;this.columns=columns;return this;
 }
 private void heading(){
  LinearLayout line=new LinearLayout(activity);
  line.setGravity(android.view.Gravity.CENTER_VERTICAL);
  line.setPadding(dp(16),dp(3),dp(16),0);
  line.addView(Magazine.strong(activity,"Laatste nieuws",21,PremiumDesign40.WHITE),new LayoutParams(0,-2,1));
  TextView all=PremiumDesign40.text(activity,"Alles zien  ›",13,PremiumDesign40.GREEN,false);
  all.setGravity(android.view.Gravity.CENTER);all.setMinHeight(dp(48));
  all.setOnClickListener(v->latest.run());line.addView(all);rows.addView(line);
 }
 private View featuredOpinion(List<JSONObject> sorted){
  for(JSONObject item:sorted){
   if(!Magazine.opinion(item)||!ArticleArtwork.approved(item))continue;
   JSONObject selected=ArticleArtwork.selected(activity,item);
   return Magazine.opinionCard(activity,selected,()->open.open(selected));
  }
  // With no published opinion, offer the real column archive instead of a fictional quote.
  JSONObject archive=new JSONObject();
  try{archive.put("headline","De Derde Helft").put("author","Sander Brink");}catch(JSONException ignored){}
  return Magazine.opinionCard(activity,archive,columns);
 }
 void artworkChanged(){rendered="";}
 private String rendered="";private boolean attached;
 private final Runnable poll=new Runnable(){public void run(){if(!attached||getWindowVisibility()!=VISIBLE)return;FeedRepository.refresh(false);postDelayed(this,60000);}};
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 public FeedPanel(Activity a,String category,boolean column,HomeFeatureView.OpenArticle open){
  this(a,category,column,open,0,Integer.MAX_VALUE);
 }
 public FeedPanel(Activity a,String category,boolean column,HomeFeatureView.OpenArticle open,int start,int limit){
  super(a);activity=a;this.category=category;this.column=column;this.open=open;this.startIndex=Math.max(0,start);this.maxItems=Math.max(1,limit);setOrientation(VERTICAL);
  LinearLayout bar=new LinearLayout(a);bar.setGravity(android.view.Gravity.CENTER_VERTICAL);bar.setPadding(dp(10),dp(6),dp(10),dp(6));
  status=new TextView(a);status.setTextSize(11);status.setTextColor(PremiumDesign40.MUTED);bar.addView(status,new LayoutParams(0,-2,1));
  spinner=new ProgressBar(a);spinner.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(PremiumDesign40.GREEN));bar.addView(spinner,new LayoutParams(dp(20),dp(20)));
  retry=new Button(a);retry.setText("Verversen");retry.setTextSize(11);retry.setTextColor(PremiumDesign40.GREEN);retry.setBackgroundColor(android.graphics.Color.TRANSPARENT);retry.setOnClickListener(v->FeedRepository.refresh(true));bar.addView(retry,new LayoutParams(-2,dp(44)));addView(bar);
  rows=new LinearLayout(a);rows.setOrientation(VERTICAL);addView(rows);
 }
 @Override protected void onAttachedToWindow(){super.onAttachedToWindow();attached=true;FeedRepository.subscribe(activity,this);removeCallbacks(poll);post(poll);}
 @Override protected void onDetachedFromWindow(){attached=false;removeCallbacks(poll);FeedRepository.unsubscribe(this);super.onDetachedFromWindow();}
 @Override protected void onWindowVisibilityChanged(int visibility){super.onWindowVisibilityChanged(visibility);if(attached){removeCallbacks(poll);if(visibility==VISIBLE)post(poll);}}
 public void changed(JSONObject data,boolean loading,boolean failed){
  boolean slow=FeedRepository.awaitingSlowResponse();
  retry.setText(failed||slow?"Opnieuw proberen":"Verversen");retry.setEnabled(!loading);spinner.setVisibility(loading?VISIBLE:GONE);
  status.setText(slow?(data!=null&&data.optJSONArray("articles")!=null?
    "Verbinding duurt langer · laatste gecontroleerde nieuws zichtbaar":
    "Verbinding duurt langer · nieuws wordt op de achtergrond opgehaald"):
    failed?(data!=null&&data.optJSONArray("articles")!=null?"Verbinding tijdelijk onderbroken · laatste gecontroleerde nieuws":"Nieuws tijdelijk niet beschikbaar."):
    loading?(data!=null&&data.optJSONArray("articles")!=null?"Nieuws bijwerken · laatste gecontroleerde nieuws zichtbaar":"Nieuws bijwerken…"):
    (activity.getSharedPreferences("voetbalhub_editorial",0).getLong("last_fetch_at",0)==0?"Opgeslagen selectie · trek omlaag om te vernieuwen":"Nieuws bijgewerkt · trek omlaag om te vernieuwen"));
  boolean noArticles=data==null||data.optJSONArray("articles")==null||data.optJSONArray("articles").length()==0;
  getChildAt(0).setVisibility(startIndex==0&&(failed||slow||noArticles)?VISIBLE:GONE);
  if(data==null||data.optJSONArray("articles")==null){rows.removeAllViews();rendered="";return;}String fingerprint=data.optJSONArray("articles").toString();if(fingerprint.equals(rendered))return;rendered=fingerprint;
  ScrollView scroll=null;android.view.ViewParent p=getParent();while(p instanceof View){if(p instanceof ScrollView){scroll=(ScrollView)p;break;}p=p.getParent();}final ScrollView sc=scroll;
  String anchor=null;int offset=0;if(sc!=null&&sc.getScrollY()>0)for(int i=0;i<rows.getChildCount();i++){View child=rows.getChildAt(i);int[] pos=new int[2],sp=new int[2];child.getLocationOnScreen(pos);sc.getLocationOnScreen(sp);if(pos[1]+child.getHeight()>sp[1]&&pos[1]<sp[1]+sc.getHeight()){anchor=String.valueOf(child.getTag());offset=pos[1]-sp[1];break;}}
  rows.removeAllViews();JSONArray list=data.optJSONArray("articles");ArrayList<JSONObject> sorted=new ArrayList<>();for(int i=0;i<list.length();i++){JSONObject row=list.optJSONObject(i);if(row!=null)sorted.add(row);}sorted.sort((x,y)->y.optString("publishedAt").compareTo(x.optString("publishedAt")));HashSet<String> ids=new HashSet<>(),headlines=new HashSet<>();
  int matching=0;boolean featuredSeen=false;
  boolean home="Voor jou".equals(category)&&!column;
  View opinion=latest==null?null:featuredOpinion(sorted);

  for(JSONObject original:sorted){JSONObject row;try{row=ArticleArtwork.selected(activity,new JSONObject(original.toString()));}catch(Exception ignored){continue;}boolean isColumn="column".equalsIgnoreCase(row.optString("type"))||"column".equalsIgnoreCase(row.optString("category"))||"de derde helft".equalsIgnoreCase(row.optString("category"));
   if("Opinie".equals(category)&&!column){
    if(!Magazine.opinion(row))continue;
   }else if(column!=isColumn)continue;
   if(home&&Magazine.opinion(row)&&ArticleArtwork.approved(row)){
    if(!featuredSeen){featuredSeen=true;continue;}
   }
   if(!ids.add(row.optString("id"))||!headlines.add(row.optString("headline").trim().toLowerCase(Locale.ROOT)))continue;
   String cat=row.optString("category").toLowerCase(Locale.ROOT),title=row.optString("headline").toLowerCase(Locale.ROOT);if(!column&&"Transfers".equals(category)&&!cat.contains("gerucht")&&!"rumour".equals(row.optString("transferStatus"))&&!cat.contains("transfer")&&!title.matches(".*(transfer|contract|versterking|vertrek).*"))continue;
   if(!column&&"Eredivisie".equals(category)&&!cat.contains("eredivisie"))continue;
   if(!column&&"Buitenland".equals(category)&&!cat.matches(".*(buitenland|premier league|bundesliga|serie a|la liga|champions|europa|conference).*"))continue;
   int presentationIndex=matching++;
   if(presentationIndex<startIndex)continue;
   if(presentationIndex-startIndex>=maxItems)break;
   try{row.put("presentationIndex40",presentationIndex);}catch(Exception ignored){}
   boolean lead=latest!=null&&presentationIndex==0;
   View card=lead?Magazine.hero(activity,row,()->open.open(row)):new NewsListCard(activity,row,()->open.open(row));
   card.setTag(row.optString("id"));rows.addView(card,new LayoutParams(-1,-2));
   if(lead)heading();
  }
  if(opinion!=null&&sorted.size()>0)rows.addView(opinion,new LayoutParams(-1,-2));
  if(rows.getChildCount()==0&&startIndex==0){TextView empty=new TextView(activity);empty.setText("Er zijn nog geen berichten in deze rubriek.");empty.setTextColor(PremiumDesign40.MUTED);empty.setPadding(dp(12),dp(12),dp(12),dp(12));rows.addView(empty);}
  final String keep=anchor;final int dy=offset;if(sc!=null&&keep!=null)rows.post(()->{for(int i=0;i<rows.getChildCount();i++){View child=rows.getChildAt(i);if(keep.equals(child.getTag())){int[] cp=new int[2],sp=new int[2];child.getLocationOnScreen(cp);sc.getLocationOnScreen(sp);sc.scrollBy(0,cp[1]-sp[1]-dy);break;}}});
 }
}
