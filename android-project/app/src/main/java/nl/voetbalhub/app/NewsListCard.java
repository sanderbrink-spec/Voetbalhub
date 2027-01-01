package nl.voetbalhub.app;

import android.app.Activity;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.widget.ImageView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.json.JSONObject;

/** Quiet photo-led news row with bounded copy and accessible full headline. */
public final class NewsListCard extends LinearLayout {
 private int dp(int n){return PremiumDesign40.dp(getContext(),n);}
 public NewsListCard(Activity activity,JSONObject article,Runnable open){
  super(activity);
  setOrientation(HORIZONTAL);setGravity(Gravity.CENTER_VERTICAL);setWillNotDraw(false);
  setPadding(dp(16),dp(9),dp(16),dp(10));
  int width=Math.min(185,Math.round(getResources().getConfiguration().screenWidthDp*
     (getResources().getConfiguration().fontScale>1.3f?.28f:.365f)));
  FrameLayout frame=new FrameLayout(activity);
  GradientDrawable bg=new GradientDrawable();bg.setColor(PremiumDesign40.SURFACE);bg.setCornerRadius(dp(8));
  frame.setBackground(bg);frame.setClipToOutline(true);
  ImageView image=new ImageView(activity);image.setScaleType(ImageView.ScaleType.CENTER_CROP);
  frame.addView(image,new FrameLayout.LayoutParams(-1,-1));
  LayoutParams lp=new LayoutParams(dp(width),dp(Math.round(width*.46f)));lp.rightMargin=dp(12);addView(frame,lp);
  LinearLayout copy=new LinearLayout(activity);copy.setOrientation(VERTICAL);addView(copy,new LayoutParams(0,-2,1));
  LinearLayout meta=new LinearLayout(activity);meta.setGravity(Gravity.CENTER_VERTICAL);
  String label=Magazine.label(article);
  TextView category=Magazine.strong(activity,label,10,label.startsWith("GERUCHT")?PremiumDesign40.GREEN:PremiumDesign40.MUTED);
  category.setMaxLines(1);category.setEllipsize(android.text.TextUtils.TruncateAt.END);
  meta.addView(category,new LayoutParams(-2,-2,0));
  String age=age(article.optString("publishedAt",""));
  if(!age.isEmpty()){
   TextView time=PremiumDesign40.text(activity,"  ·  "+age,10,PremiumDesign40.MUTED,false);
   time.setSingleLine();meta.addView(time,new LayoutParams(0,-2,1));
  }
  copy.addView(meta);
  TextView title=Magazine.strong(activity,article.optString("headline","Voetbalnieuws"),15,PremiumDesign40.WHITE);
  title.setPadding(0,dp(4),0,0);copy.addView(title);
  setContentDescription(article.optString("headline","Voetbalnieuws"));setOnClickListener(v->open.run());
  PremiumDesign40.touch(this);
  EditorialPhotos.bind(activity,image,article,640);
 }
 private final android.graphics.Paint edge=new android.graphics.Paint();
 @Override protected void onDraw(android.graphics.Canvas canvas){
  super.onDraw(canvas);edge.setColor(PremiumDesign40.EDGE);
  canvas.drawRect(dp(16),getHeight()-1,getWidth()-dp(16),getHeight(),edge);
 }
 private static String age(String date){try{long minutes=(System.currentTimeMillis()-Instant.parse(date).toEpochMilli())/60000;if(minutes<0)return "";if(minutes<60)return minutes<2?"Zojuist":minutes+" min";if(minutes<1440)return minutes/60+" uur";if(minutes<10080)return minutes/1440+" d";return DateTimeFormatter.ofPattern("d MMM",new Locale("nl","NL")).withZone(ZoneId.of("Europe/Amsterdam")).format(Instant.parse(date));}catch(Exception ignored){return "";}}
}
