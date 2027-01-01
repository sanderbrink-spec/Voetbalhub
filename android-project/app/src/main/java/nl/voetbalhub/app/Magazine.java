package nl.voetbalhub.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.Locale;
import static nl.voetbalhub.app.PremiumDesign40.*;

/** The magazine uses the same article objects, photos and reading list as the reader. */
final class Magazine {
    static final int PAPER=0xFFCEFBE5;
    static final Locale NL=new Locale("nl","NL");
    private Magazine(){}

    static final class Mark extends Drawable {
        final String kind;
        final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        Mark(String kind,int color){
            this.kind=kind;
            pen.setColor(color);
            pen.setStrokeWidth(1.7f);
            pen.setStrokeCap(Paint.Cap.ROUND);
            pen.setStrokeJoin(Paint.Join.ROUND);
            pen.setStyle(Paint.Style.STROKE);
        }
        public void setAlpha(int a){pen.setAlpha(a);}
        public void setColorFilter(ColorFilter f){pen.setColorFilter(f);}
        public int getOpacity(){return PixelFormat.TRANSLUCENT;}
        public void draw(Canvas c){
            Rect b=getBounds();
            c.save();c.translate(b.left,b.top);
            Path p=new Path();
            if("logo".equals(kind)){
                c.scale(b.width()/44f,b.height()/30f);
                pen.setStrokeWidth(1.35f);
                p.moveTo(1,1);p.lineTo(19,1);p.lineTo(26,9);p.lineTo(35,1);
                p.lineTo(43,1);p.lineTo(31,29);p.lineTo(13,29);p.close();
                p.moveTo(21,4);p.lineTo(21,29);c.drawCircle(21,15,5.4f,pen);
            }else{
                float s=Math.min(b.width(),b.height())/24f;
                c.translate((b.width()-24*s)/2,(b.height()-24*s)/2);c.scale(s,s);
                switch(kind){
                    case "search":
                        c.drawCircle(10,10,7,pen);c.drawLine(15,15,21,21,pen);break;
                    case "bell":
                        p.moveTo(3,18);p.cubicTo(8,14,2,4,12,4);p.cubicTo(22,4,16,14,21,18);p.close();
                        c.drawLine(12,2,12,4,pen);c.drawArc(10,18,14,22,10,160,false,pen);break;
                    case "Home":
                        p.moveTo(2,11);p.lineTo(12,2);p.lineTo(22,11);p.moveTo(5,9);p.lineTo(5,21);
                        p.lineTo(10,21);p.lineTo(10,14);p.lineTo(14,14);p.lineTo(14,21);p.lineTo(19,21);p.lineTo(19,9);break;
                    case "Wedstrijden":
                        c.drawRoundRect(3,5,21,21,3,3,pen);c.drawLine(3,10,21,10,pen);
                        for(int x:new int[]{8,16})c.drawLine(x,2,x,7,pen);break;
                    case "Profiel":
                        c.drawCircle(12,7,4.5f,pen);p.moveTo(3,21);p.cubicTo(3,11,21,11,21,21);p.close();break;
                    default:
                        if("filled".equals(kind))pen.setStyle(Paint.Style.FILL_AND_STROKE);
                        p.moveTo(5,21);p.lineTo(5,5);p.quadTo(5,3,7,3);p.lineTo(17,3);p.quadTo(19,3,19,5);
                        p.lineTo(19,21);p.lineTo(12,16);p.close();
                }
            }
            c.drawPath(p,pen);c.restore();
        }
    }
    static void header(Activity a){
        LinearLayout h=a.findViewById(R.id.header);
        h.setBackgroundColor(INK);h.setPadding(dp(a,16),0,dp(a,6),0);
        h.getLayoutParams().height=dp(a,51);
        ImageView logo=a.findViewById(R.id.logo);
        logo.setScaleType(ImageView.ScaleType.FIT_XY);
        logo.setImageDrawable(new Mark("logo",GREEN));
        logo.setLayoutParams(new LinearLayout.LayoutParams(dp(a,44),dp(a,30)));
        TextView name=a.findViewById(R.id.title);
        ((View)name.getParent()).setPadding(dp(a,5),0,0,0);
        name.setText("Veldio");name.setTypeface(Typeface.create("sans-serif-black",Typeface.ITALIC));
        name.setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP,27);name.setLetterSpacing(-.04f);
        name.setTextColor(WHITE);name.setIncludeFontPadding(false);name.setPadding(0,0,dp(a,5),0);
        a.findViewById(R.id.subtitle).setVisibility(View.GONE);
        for(int id:new int[]{R.id.search,R.id.settings}){
            ImageButton button=a.findViewById(id);
            button.setLayoutParams(new LinearLayout.LayoutParams(dp(a,48),dp(a,48)));
            button.setPadding(dp(a,11),dp(a,11),dp(a,11),dp(a,11));
            button.setScaleType(ImageView.ScaleType.FIT_XY);button.setBackgroundColor(Color.TRANSPARENT);
            button.setImageTintList(null);button.setImageDrawable(new Mark(id==R.id.search?"search":"bell",WHITE));
            button.setContentDescription(id==R.id.search?"Zoeken":"Meldingen");touch(button);
        }
        HorizontalScrollView tabs=a.findViewById(R.id.chipsScroll);
        tabs.setFillViewport(true);tabs.setBackgroundColor(INK);tabs.setPadding(dp(a,6),0,dp(a,6),0);
        tabs.getLayoutParams().height=dp(a,40);
        LinearLayout nav=a.findViewById(R.id.nav);
        nav.setElevation(0);nav.setBackgroundColor(INK);nav.setPadding(0,0,0,0);
        nav.getLayoutParams().height=dp(a,Math.max(58,Math.round(35+20*a.getResources().getConfiguration().fontScale)));
    }
    static void tab(Activity a,TextView t,boolean selected){
        t.setGravity(Gravity.CENTER);t.setSingleLine();t.setSelected(selected);
        t.setPadding(dp(a,8),0,dp(a,8),dp(a,2));t.setTextColor(selected?GREEN:WHITE);
        t.setTypeface(Typeface.create(selected?"sans-serif-black":"sans-serif-medium",Typeface.NORMAL));
        t.setTextSize(Math.min(15,Math.max(12,a.getResources().getConfiguration().screenWidthDp/26)));
        if(selected)t.setBackground(new ColorDrawable(GREEN){
            @Override public void draw(Canvas c){
                c.save();c.clipRect(dp(a,6),getBounds().bottom-dp(a,3),getBounds().right-dp(a,6),getBounds().bottom);
                super.draw(c);c.restore();
            }
        });
        touch(t);
    }
    static TextView strong(Context a,String value,int size,int color){
        TextView t=text(a,value,size,color,true);
        t.setTypeface(Typeface.create("sans-serif-black",Typeface.NORMAL));t.setLetterSpacing(-.023f);
        t.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_BALANCED);
        return t;
    }
    static String author(JSONObject r){
        String name=r.optString("author","").split(" · ")[0].replaceFirst("^Door ","").trim();
        return name.isEmpty()?"Veldio":name;
    }
    static int portrait(Context c,JSONObject r){
        String id=r.optString("journalistId","");
        if(!id.matches("[a-z]{3,12}")||!author(r).equalsIgnoreCase(id))return 0;
        return c.getResources().getIdentifier("veldio_"+id,"drawable",c.getPackageName());
    }
    static boolean opinion(JSONObject r){
        return r.optString("category").matches("(?i)opinie|column|de derde helft")||
            r.optString("type").matches("(?i)column|opinion");
    }
    static String displayTitle(JSONObject r){
        String title=r.optString("headline","Voetbalnieuws");
        return label(r).startsWith("GERUCHT")?title.replaceFirst("(?i)^gerucht\\s*[|:]\\s*",""):title;
    }
    static String label(JSONObject r){
        String s=r.optString("category","Nieuws");
        if(s.equalsIgnoreCase("Geruchten"))s="Gerucht";
        if(r.optJSONObject("imageReview")!=null&&r.optJSONObject("imageReview").optBoolean("generated"))s+=" · AI";
        return s.toUpperCase(NL);
    }
    static void bookmark(ImageButton button,JSONObject r){
        boolean saved=EditorialStore.contains(button.getContext(),r);
        button.setImageDrawable(new Mark(saved?"filled":"Bewaard",saved?GREEN:WHITE));
        button.setContentDescription(saved?"Verwijder uit bewaarde artikelen":"Bewaar artikel");
    }
    // Only the text and minimum height determine card size, never bitmap dimensions.
    private static FrameLayout cover(Activity a){
        return new FrameLayout(a){
            @Override protected void onMeasure(int w,int h){
                int width=MeasureSpec.getSize(w);
                View copy=getChildAt(getChildCount()-1);
                measureChild(copy,w,MeasureSpec.makeMeasureSpec(0,MeasureSpec.UNSPECIFIED));
                int height=Math.max(getMinimumHeight(),copy.getMeasuredHeight());
                super.onMeasure(MeasureSpec.makeMeasureSpec(width,MeasureSpec.EXACTLY),
                    MeasureSpec.makeMeasureSpec(height,MeasureSpec.EXACTLY));
            }
        };
    }
    static View hero(Activity a,JSONObject r,Runnable open){
        FrameLayout frame=cover(a);
        frame.setMinimumHeight(dp(a,Math.min(430,Math.round(a.getResources().getConfiguration().screenWidthDp*.80f))));
        ImageView image=new ImageView(a);
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        frame.addView(image,new FrameLayout.LayoutParams(-1,-1));
        EditorialPhotos.bind(a,image,r,1080);
        View shade=new View(a);
        shade.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0x00081020,0x00081020,0x40081020,0xE8081020,INK}));
        frame.addView(shade,new FrameLayout.LayoutParams(-1,-1));
        LinearLayout copy=new LinearLayout(a);copy.setOrientation(LinearLayout.VERTICAL);
        copy.setPadding(dp(a,16),dp(a,56),dp(a,6),dp(a,7));
        copy.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x00081020,0xA0081020,INK}));
        copy.addView(strong(a,label(r),12,GREEN));
        TextView title=strong(a,displayTitle(r),a.getResources().getConfiguration().screenWidthDp<360?22:25,WHITE);
        title.setPadding(0,dp(a,4),dp(a,10),dp(a,4));title.setLineSpacing(0,.96f);copy.addView(title);
        LinearLayout line=new LinearLayout(a);line.setGravity(Gravity.CENTER_VERTICAL);
        int face=portrait(a,r);
        ImageView photo=new ImageView(a);
        if(face!=0){
            photo.setImageResource(face);photo.setScaleType(ImageView.ScaleType.CENTER_CROP);
            GradientDrawable oval=new GradientDrawable();oval.setShape(GradientDrawable.OVAL);oval.setColor(INK);
            photo.setBackground(oval);photo.setClipToOutline(true);
        }else{photo.setScaleType(ImageView.ScaleType.FIT_XY);photo.setImageDrawable(new Mark("logo",GREEN));}
        line.addView(photo,new LinearLayout.LayoutParams(dp(a,32),dp(a,face!=0?32:22)));
        JSONArray body=r.optJSONArray("body");int words=0;
        if(body!=null)for(int i=0;i<body.length();i++)words+=body.optString(i).trim().split("\\s+").length;
        TextView by=text(a,author(r)+"   ·   "+Math.max(1,(words+199)/200)+" min lezen",12,WHITE,false);
        by.setPadding(dp(a,10),0,0,0);line.addView(by,new LinearLayout.LayoutParams(0,-2,1));
        ImageButton save=new ImageButton(a);save.setBackgroundColor(Color.TRANSPARENT);
        save.setScaleType(ImageView.ScaleType.FIT_XY);int pad=dp(a,12);save.setPadding(pad,pad,pad,pad);
        bookmark(save,r);touch(save);
        save.setOnClickListener(v->{EditorialStore.toggle(a,r);bookmark(save,r);});
        line.addView(save,new LinearLayout.LayoutParams(dp(a,48),dp(a,48)));copy.addView(line);
        frame.addView(copy,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        frame.setContentDescription(r.optString("headline"));frame.setOnClickListener(v->open.run());touch(frame);
        return frame;
    }
    static View opinionCard(Activity a,JSONObject r,Runnable open){
        FrameLayout box=cover(a);box.setBackgroundColor(PAPER);box.setMinimumHeight(dp(a,114));
        boolean columnist="Sander Brink".equalsIgnoreCase(author(r));
        int face=columnist?R.drawable.column_sander_brink_clean:portrait(a,r);
        int width=dp(a,Math.min(180,Math.round(a.getResources().getConfiguration().screenWidthDp*.35f)));
        ImageView photo=new ImageView(a);
        if(face!=0){
            photo.setScaleType(columnist?ImageView.ScaleType.FIT_END:ImageView.ScaleType.CENTER_CROP);photo.setImageResource(face);
            box.addView(photo,new FrameLayout.LayoutParams(width,-1,Gravity.END));
            View fade=new View(a);
            fade.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{PAPER,0x00CEFBE5,0x00CEFBE5,0x00CEFBE5}));
            box.addView(fade,new FrameLayout.LayoutParams(width,-1,Gravity.END));
        }else{
            TextView mark=strong(a,"“",102,0x20204439);
            box.addView(mark,new FrameLayout.LayoutParams(dp(a,76),-2,Gravity.END|Gravity.CENTER_VERTICAL));
        }
        LinearLayout copy=new LinearLayout(a);copy.setOrientation(LinearLayout.VERTICAL);
        copy.setPadding(dp(a,16),dp(a,15),face!=0?width:dp(a,54),dp(a,15));
        copy.addView(strong(a,"OPINIE   /   "+author(r).toUpperCase(NL),10,INK));
        String headline=r.optString("headline").replaceFirst("(?i)^opinie\\s*[:|]\\s*","");
        TextView title=text(a,headline,headline.length()>56?19:23,INK,true);title.setTypeface(Typeface.SERIF,Typeface.BOLD);
        title.setPadding(0,dp(a,7),0,0);title.setLineSpacing(0,.95f);copy.addView(title);
        box.addView(copy,new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER_VERTICAL));
        box.setTag(r.optString("id"));box.setContentDescription(r.optString("headline"));box.setOnClickListener(v->open.run());touch(box);
        return box;
    }
}
