using System;
using System.Collections.Generic;
using UnityEngine;

public sealed partial class PartyGame
{
    static readonly Color Deep = new Color(.40f,.25f,.14f);
    static readonly Color Cream = new Color(1f,.95f,.80f);
    static readonly Color Red = new Color(.91f,.33f,.35f);
    static readonly Color Yellow = new Color(.97f,.71f,.18f);

    bool portraitLayout;
    float designHeight;
    Vector2 touchDirection;
    bool touchPush, clickedPush;
    Texture2D portraitGarden, roundDisc;
    Texture2D[] blooms;
    Texture2D innerLawn;
    int joystickFinger = -1;
    Vector2 joystickOffset;
    Vector2 GardenPoint(Vector2 cell) => portraitLayout
        ? new Vector2(39+cell.x*98,designHeight*.229f+cell.y*designHeight*.052f)
        : new Vector2(202+cell.x*81,149+cell.y*49);

    GUIStyle roundedPlate;
    float PlayerSize => portraitLayout ? 175f : 108f;
    Texture2D referenceTitle, referenceGoals, referenceScore, pixelTree;
    readonly Dictionary<string,Texture2D> referenceButtons = new Dictionary<string,Texture2D>();

    void RoundFill(Rect rect,Color color)
    {
        if (Event.current.type != EventType.Repaint) return;
        if (roundedPlate == null)
        {
            const int size=48, radius=16;
            var texture=new Texture2D(size,size,TextureFormat.RGBA32,false);
            for(int y=0;y<size;y++)
            for(int x=0;x<size;x++)
            {
                float dx=Mathf.Max(radius-x-.5f,x+.5f-(size-radius));
                float dy=Mathf.Max(radius-y-.5f,y+.5f-(size-radius));
                float edge=Mathf.Sqrt(Mathf.Max(0,dx)*Mathf.Max(0,dx)+Mathf.Max(0,dy)*Mathf.Max(0,dy));
                texture.SetPixel(x,y,new Color(1,1,1,Mathf.Clamp01(radius+.5f-edge)));
            }
            texture.Apply();
            roundedPlate=new GUIStyle {border=new RectOffset(16,16,16,16)};
            roundedPlate.normal.background=texture;
        }
        var old=GUI.color;
        GUI.color=color;
        roundedPlate.Draw(rect,false,false,false,false);
        GUI.color=old;
    }

    void GardenPanel(Rect rect, Color color)
    {
        RoundFill(new Rect(rect.x,rect.y+5,rect.width,rect.height),new Color(.18f,.11f,.05f,.40f));
        RoundFill(rect,new Color(.33f,.17f,.08f));
        RoundFill(new Rect(rect.x+2,rect.y+2,rect.width-4,rect.height-4),new Color(.94f,.73f,.42f));
        RoundFill(new Rect(rect.x+5,rect.y+5,rect.width-10,rect.height-10),color);
    }

    GUIStyle goldSurface, goldBadge;

    void GoldPanel(Rect rect,bool badge=false)
    {
        if (Event.current.type!=EventType.Repaint) return;
        ref GUIStyle surface=ref (badge ? ref goldBadge : ref goldSurface);
        if (surface==null)
        {
            const int size=96;
            int radius=badge?14:20;
            var texture=new Texture2D(size,size,TextureFormat.RGBA32,false);
            var top=badge?new Color(1,.91f,.73f):new Color(1,.98f,.87f);
            var bottom=badge?new Color(.92f,.70f,.42f):new Color(.97f,.84f,.61f);
            for(int y=0;y<size;y++)
            for(int x=0;x<size;x++)
            {
                float dx=Mathf.Max(0,Mathf.Max(radius-x-.5f,x+.5f-(size-radius)));
                float dy=Mathf.Max(0,Mathf.Max(radius-y-.5f,y+.5f-(size-radius)));
                float inside=radius-Mathf.Sqrt(dx*dx+dy*dy);
                float edge=Mathf.Min(inside,Mathf.Min(Mathf.Min(x+.5f,size-x-.5f),Mathf.Min(y+.5f,size-y-.5f)));
                float grain=Mathf.Sin(x*.73f+y*1.29f)*Mathf.Sin(x*1.91f-y*.58f)*.018f;
                var color=Color.Lerp(bottom,top,y/(size-1f));
                color+=new Color(grain,grain,grain,0);
                if (edge<1.5f) color=new Color(.48f,.27f,.12f);
                else if (edge<4) color=new Color(.91f,.64f,.33f);
                else if (edge<6) color=new Color(1,.93f,.73f);
                color.a=Mathf.Clamp01(edge+.5f);
                texture.SetPixel(x,y,color);
            }
            texture.Apply(false,true);
            surface=new GUIStyle {border=new RectOffset(radius,radius,radius,radius)};
            surface.normal.background=texture;
        }
        if (!badge) RoundFill(new Rect(rect.x,rect.y+5,rect.width,rect.height),new Color(.18f,.11f,.05f,.38f));
        surface.Draw(rect,false,false,false,false);
    }

    bool GardenButton(Rect rect, string title, bool enabled = true)
    {
        if ((portraitLayout || !playing) && referenceButtons.TryGetValue(title,out var skin) && skin!=null)
        {
            var old=GUI.color;
            if (!enabled) GUI.color=new Color(.76f,.72f,.66f,.85f);
            else if (rect.Contains(Event.current.mousePosition))
                GUI.color=Input.GetMouseButton(0)?new Color(.86f,.82f,.76f):new Color(1.12f,1.10f,1.04f);
            GUI.DrawTexture(rect,skin);
            GUI.color=old;
            Label(new Rect(rect.x+rect.width*.37f,rect.y,rect.width*.55f,rect.height),title,portraitLayout?31:18);
            return enabled && GUI.Button(rect,new GUIContent("",title),GUIStyle.none);
        }
        Color color=title=="Undo" ? new Color(.66f,.14f,.17f)
            : title=="Hint" ? new Color(.91f,.46f,.04f)
            : title=="Restart" ? new Color(.14f,.36f,.68f)
            : title.StartsWith("Play") ? new Color(.31f,.48f,.10f)
            : new Color(.76f,.51f,.28f);
        if(!enabled) color=Color.Lerp(color,new Color(.49f,.40f,.32f),.36f);
        else if(rect.Contains(Event.current.mousePosition))
            color=Color.Lerp(color,Input.GetMouseButton(0)?Deep:Cream,.18f);
        GardenPanel(rect,color);
        RoundFill(new Rect(rect.x+10,rect.y+8,rect.width-20,Mathf.Max(7,rect.height*.30f)),new Color(1,1,1,.12f));
        Label(rect,title,portraitLayout ? 29 : 18);
        return enabled && GUI.Button(rect,new GUIContent("",title),GUIStyle.none);
    }

    Texture2D contactShadow;

    void DrawContactShadow(Vector2 foot,float width,float height)
    {
        if (Event.current.type != EventType.Repaint) return;
        if (contactShadow == null)
        {
            const int resolution = 64;
            contactShadow = new Texture2D(resolution,resolution,TextureFormat.RGBA32,false)
                { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp };
            for (int y=0;y<resolution;y++)
            for (int x=0;x<resolution;x++)
            {
                float dx=2*(x+.5f)/resolution-1;
                float dy=2*(y+.5f)/resolution-1;
                float falloff=Mathf.Clamp01(1-dx*dx-dy*dy);
                contactShadow.SetPixel(x,y,new Color(.25f,.21f,.09f,falloff*falloff*.31f));
            }
            contactShadow.Apply(false,true);
        }
        GUI.DrawTexture(new Rect(foot.x-width*.47f,foot.y-height*.55f,width,height),contactShadow);
    }

    void GardenObject(Texture2D texture, Vector2 foot, float width, float height, Color fallback)
    {
        var rect = new Rect(foot.x-width/2,foot.y-height,width,height);
        if (texture != null)
        {
            DrawContactShadow(foot,width*.83f,height*.22f);
            GUI.DrawTexture(rect,texture);
        }
        else GardenPanel(rect,fallback);
    }

    Texture2D gardenGrass;
    static readonly Vector2[] Boundary = {
        new Vector2(2,.5f),new Vector2(7,.5f),new Vector2(8.5f,2),new Vector2(8.5f,5),
        new Vector2(7,6.5f),new Vector2(2,6.5f),new Vector2(.5f,5),new Vector2(.5f,2)
    };

    void LoadSortArt()
    {
        gardenGrass = UnityEngine.Resources.Load<Texture2D>("Sort/GardenBackground");
        portraitGarden = UnityEngine.Resources.Load<Texture2D>("Sort/GardenPortrait");
        Texture2D Load(string key) => UnityEngine.Resources.Load<Texture2D>("Sort/"+key);
        flowers['R']=("Red",Load("RedBox"),Load("RedStation"),Red);
        flowers['Y']=("Yellow",Load("YellowBox"),Load("YellowStation"),Yellow);
        flowers['B']=("Blue",Load("BlueBox"),Load("BlueStation"),new Color(.25f,.57f,.91f));
        flowers['V']=("Purple",Load("PurpleBox"),Load("PurpleStation"),new Color(.62f,.34f,.80f));
        pixelTree=Load("PixelTree");
        if (pixelTree!=null) pixelTree.filterMode=FilterMode.Point;
        referenceTitle=Load("RefTitle");
        referenceGoals=Load("RefGoals");
        referenceScore=Load("RefScore");
        foreach(string title in new[] {"Back","Undo","Hint","Restart","Push"})
            referenceButtons[title]=Load("Ref"+title);
        innerLawn=Load("LawnOverlay");
        blooms=new[] {Load("BloomPink"),Load("BloomGold"),Load("BloomWhite"),Load("BloomRose")};
        const int size=96;
        roundDisc=new Texture2D(size,size,TextureFormat.RGBA32,false);
        for(int y=0;y<size;y++)
        for(int x=0;x<size;x++)
        {
            float dx=(x+.5f)/size*2-1,dy=(y+.5f)/size*2-1;
            float radius=Mathf.Sqrt(dx*dx+dy*dy);
            float edge=Mathf.Clamp01((1-radius)*size*.5f);
            float shade=Mathf.Lerp(.82f,1,(dy+1)*.5f)*(radius>.91f?.83f:1f);
            roundDisc.SetPixel(x,y,new Color(shade,shade,shade,edge));
        }
        roundDisc.Apply(false,true);

    }

    void DrawGardenBackground()
    {
        for (int i=0;i<7;i++)
        {
            float t = Mathf.Repeat(Time.unscaledTime*.11f+i*.17f,1);
            float x = 53+i*125+Mathf.Sin(t*9+i)*18;
            Fill(new Rect(x,52+t*500,4,2),new Color(1,.72f,.72f,Mathf.Sin(t*Mathf.PI)*.65f));
        }
    }

    void PaperText(Rect rect,string text,int size)
    {
        var style = Style(GUI.skin.label,size);
        style.normal.textColor = new Color(.30f,.18f,.10f);
        GUI.Label(rect,text,style);
    }

    void DrawSortTitle()
    {
        var rect = portraitLayout ? new Rect(213,designHeight*.008f,534,designHeight*.087f) : new Rect(265,25,430,60);
        if(referenceTitle!=null) GUI.DrawTexture(rect,referenceTitle);
        else GardenPanel(rect,Cream);
        PaperText(new Rect(rect.x+rect.width*.09f,rect.y+rect.height*.06f,rect.width*.82f,rect.height*.81f),
            playing ? $"GARDEN SORT  /  {board.Level+1:00}" : "GARDEN SORT",portraitLayout?37:24);
    }

    void Bloom(Vector2 root,float width,int variant,float phase)
    {
        var image=blooms?[variant%4];
        if(image==null) return;
        float height=width*image.height/image.width;
        DrawContactShadow(root,width*.9f,height*.28f);
        float bend=Mathf.Sin(Time.unscaledTime*1.35f+phase)*width*.025f;
        for(int band=0;band<5;band++)
        {
            float t=band/5f;
            GUI.DrawTextureWithTexCoords(new Rect(root.x-width/2+bend*t*t,root.y-height*(band+1)/5f,width,height/5f+.4f),
                image,new Rect(0,t,1,.2f));
        }
    }

    readonly Dictionary<char,(string name,Texture2D box,Texture2D station,Color tint)> flowers =
        new Dictionary<char,(string,Texture2D,Texture2D,Color)>();

    void DrawInnerLawn()
    {
        if(innerLawn==null) return;
        for (int y=1;y<=6;y++)
        for (int x=1;x<=8;x++)
        {
            var cell = new Vector2Int(x,y);
            if (!board.IsFloor(cell) && board.Layout[y][x]!='T') continue;
            var min = GardenPoint((Vector2)cell-Vector2.one*.5f);
            var max = GardenPoint((Vector2)cell+Vector2.one*.5f);
            var previous = GUI.color;
            float tone = (x+y)%2==0 ? 1f : .86f;
            GUI.color = new Color(tone,tone,tone,.75f);
            GUI.DrawTextureWithTexCoords(new Rect(min.x,min.y,max.x-min.x,max.y-min.y),
                innerLawn,new Rect(.38f,.53f,.10f,.19f));
            GUI.color = previous;
        }
    }

    void DrawFlowerBoundary(bool front)
    {
        for(int index=0;index<Boundary.Length;index++)
        {
            if ((index>=2 && index<=6)!=front) continue;
            var a=GardenPoint(Boundary[index]);
            var b=GardenPoint(Boundary[(index+1)%Boundary.Length]);
            int count=Mathf.Max(2,Mathf.CeilToInt(Vector2.Distance(a,b)/(portraitLayout?42f:34f)));
            for(int item=0;item<count;item++)
            {
                int seed=index*29+item;
                var root=Vector2.Lerp(a,b,(item+.5f)/count);
                int sizeClass=(seed*7+index*3)%11;
                float width=(portraitLayout?48:40)+sizeClass*(portraitLayout?6.6f:5.7f);
                if (item==count/2 && (index==0 || index==4)) width *= 1.16f;
                Bloom(root+new Vector2(0,3),width,seed%4,seed*.61f);
                if(seed%3==0) Bloom(root+new Vector2(15,7),width*.64f,(seed+2)%4,seed*.73f);
            }
        }
    }

    Rect TouchPad => new Rect(155,designHeight*.788f,238,238);
    Rect PushPad => new Rect(516,designHeight*.805f,310,designHeight*.092f);

    void ReadTouchControls()
    {
        touchDirection=joystickOffset=Vector2.zero;
        touchPush=false;
        if(!portraitLayout) { joystickFinger=-1; return; }
        float scale=Screen.height/designHeight;
        bool tracking=false;
        for(int i=0;i<Input.touchCount;i++)
        {
            var touch=Input.GetTouch(i);
            if(touch.phase==TouchPhase.Ended || touch.phase==TouchPhase.Canceled) continue;
            var point=new Vector2((touch.position.x-(Screen.width-960*scale)/2)/scale,(Screen.height-touch.position.y)/scale);
            var delta=point-TouchPad.center;
            if(joystickFinger<0 && touch.phase==TouchPhase.Began && delta.sqrMagnitude<119*119)
                joystickFinger=touch.fingerId;
            if(touch.fingerId==joystickFinger)
            {
                tracking=true;
                joystickOffset=Vector2.ClampMagnitude(delta,73);
                if(delta.magnitude>16) touchDirection=delta.normalized;
            }
            if(touch.phase==TouchPhase.Began && PushPad.Contains(point)) touchPush=true;
        }
        if(!tracking) joystickFinger=-1;
    }

    void Disc(Vector2 center,float diameter,Color color)
    {
        if(roundDisc==null) return;
        var old=GUI.color;
        GUI.color=color;
        GUI.DrawTexture(new Rect(center.x-diameter/2,center.y-diameter/2,diameter,diameter),roundDisc);
        GUI.color=old;
    }

    void DrawTouchControls()
    {
        var center=TouchPad.center;
        Disc(center+Vector2.down*5,238,new Color(.24f,.13f,.05f,.38f));
        Disc(center,238,new Color(.46f,.25f,.11f));
        Disc(center,227,new Color(.96f,.74f,.42f));
        Disc(center,209,new Color(.83f,.65f,.36f));
        Disc(center,176,new Color(.61f,.42f,.22f,.65f));
        var knob=center+joystickOffset;
        Disc(knob+Vector2.down*6,98,new Color(.36f,.19f,.08f,.50f));
        Disc(knob,96,new Color(.59f,.34f,.15f));
        Disc(knob,85,new Color(.98f,.83f,.59f));
        if(referenceButtons.TryGetValue("Push",out var pushArt) && pushArt!=null)
        {
            var old=GUI.color;
            if(touchPush) GUI.color=new Color(.86f,.90f,.76f);
            GUI.DrawTexture(PushPad,pushArt);
            GUI.color=old;
            Label(new Rect(PushPad.x+PushPad.width*.46f,PushPad.y,PushPad.width*.46f,PushPad.height),"Push",42);
        }
        else { GardenPanel(PushPad,new Color(.33f,.51f,.12f)); Label(PushPad,"Push",39); }
        if (Input.touchCount==0 && !pushing && !paused && !board.Won &&
            GUI.Button(PushPad,GUIContent.none,GUIStyle.none)) clickedPush=true;
    }

    void DrawSort()
    {
        DrawGardenBackground();
        DrawSortTitle();
        DrawInnerLawn();
        DrawFlowerBoundary(false);
        var stack = new List<(float depth,Action draw)>();
        foreach (var goal in board.Stations) AddStation(goal.Key,goal.Value);
        foreach (var tree in board.Trees)
        {
            var root = GardenPoint(tree);
            stack.Add((root.y,()=>{
                DrawContactShadow(root,68,22);
                if (pixelTree==null) return;
                float width=portraitLayout?165f:123f;
                float height=width*pixelTree.height/pixelTree.width*1.32f;
                var previous=GUI.color;
                bool behind = Vector2Int.RoundToInt(position)==tree+Vector2Int.down;
                GUI.color=new Color(1,1,1,behind?.42f:1f);
                GUI.DrawTexture(new Rect(root.x-width/2,root.y-height,width,height),pixelTree);
                GUI.color = previous;
            }));
        }
        foreach (var box in board.Boxes)
        {
            if (pushing && box==pushTo) continue;
            AddFlower(box,board.Colors[box],1);
        }
        if (pushing)
        {
            float progress = Mathf.SmoothStep(0,1,(pushTime-.11f)/.30f);
            var live = Vector2.Lerp(pushFrom,pushTo,progress);
            AddFlower(live,pushedColor,collecting ? 1-.45f*progress : 1);
            var foot = GardenPoint(live);
            for (int i=0;i<4;i++)
                Fill(new Rect(foot.x-13+i*8,foot.y+3+i%2*3,3,2),new Color(.98f,.83f,.59f,.55f*(1-progress)));

        }
        var player = GardenPoint(position);
        stack.Add((player.y,() => {
            var motion = character?.resources?.motion?.walk;
            int row = motion?.directions == null ? -1 : Array.IndexOf(motion.directions,facing);
            if (walk == null || row<0 || motion.frameCount<1 || motion.frameSize<1)
            {
                GardenObject(null,player,24,34,Deep);
                return;
            }
            int frame = Mathf.Clamp(character.walkStopFrame-1,0,motion.frameCount-1);
            if ((moving || pushing) && !paused)
                frame = (frame + Mathf.FloorToInt(walkPhase*1000*motion.frameCount/Mathf.Max(1,motion.durationMs)))%motion.frameCount;
            DrawContactShadow(player,40,13);
            Frame(walk,motion,new Rect(player.x-PlayerSize/2,player.y-PlayerSize*162/192,PlayerSize,PlayerSize),frame,row);
        }));
        stack.Sort((a,b)=>a.depth.CompareTo(b.depth));
        foreach (var entry in stack) entry.draw();
        if (Time.unscaledTime<feedbackUntil)
        {
            float t = 1-(feedbackUntil-Time.unscaledTime)/.45f;
            var point = GardenPoint(feedbackCell);
            float ring = 23+26*t;
            GUI.color = new Color(1,.92f,.65f,1-t);
            for (int i=0;i<18;i++)
            {
                float angle=i*Mathf.PI/9;
                GUI.DrawTexture(new Rect(point.x+Mathf.Cos(angle)*ring,point.y+Mathf.Sin(angle)*ring*.35f,4,2),Texture2D.whiteTexture);
            }
            GUI.color = Color.white;
            for (int i=0;i<10;i++)
                Fill(new Rect(point.x+Mathf.Cos(i*.63f)*(15+30*t),point.y-22+Mathf.Sin(i*.63f)*(10+24*t),5,4),new Color(1,.74f,.45f,1-t));
        }

        DrawFlowerBoundary(true);

        bool active = !pushing && !board.Won && !paused;
        if (GardenButton(portraitLayout ? new Rect(32,designHeight*.027f,160,designHeight*.05f) : new Rect(37,39,104,45),"Back",active)) { ReturnToMenu(); return; }
        float goalWidth=96+board.Totals.Count*144;
        var goals = portraitLayout ? new Rect((960-goalWidth)/2,designHeight*.094f,goalWidth,designHeight*.085f) : new Rect(34,177,166,186);
        GoldPanel(goals);
        int goalIndex=0;
        foreach (char color in "RYBV")
        {
            if (!board.Totals.TryGetValue(color,out var total)) continue;
            var flower=flowers[color];
            int count=board.Collected(color);
            var slot=portraitLayout ? new Rect(goals.x+48+goalIndex*144,goals.y,144,goals.height)
                : new Rect(goals.x,goals.y+goalIndex*42,goals.width,42);
            float icon=portraitLayout?Mathf.Min(56,slot.height*.52f):34;
            var iconRect=portraitLayout
                ? new Rect(slot.center.x-icon/2,slot.y+slot.height*.10f,icon,icon)
                : new Rect(slot.x+8,slot.center.y-icon/2,icon,icon);
            if (flower.box!=null) GUI.DrawTexture(iconRect,flower.box);
            var badge=portraitLayout
                ? new Rect(slot.center.x-60,slot.y+slot.height*.60f,120,slot.height*.30f)
                : new Rect(slot.x+45,slot.y+5,113,32);
            GoldPanel(badge,true);
            PaperText(badge,$"{flower.name} {count}/{total}",portraitLayout?21:16);
            goalIndex++;
        }
        var score = portraitLayout ? new Rect(170,designHeight*.640f,620,designHeight*.050f) : new Rect(235,534,238,58);
        if(portraitLayout && referenceScore!=null) GUI.DrawTexture(score,referenceScore);
        else GardenPanel(score,Cream);
        PaperText(score,$"Moves {Mathf.FloorToInt(walkedDistance)}  /  Pushes {board.Moves}",portraitLayout?30:18);
        if (GardenButton(portraitLayout ? new Rect(90,designHeight*.700f,254,designHeight*.055f) : new Rect(490,534,106,58),"Undo",active && board.Moves>0))
        {
            board.Undo();
            position = prePushPositions.Pop();
            velocity = Vector2.zero;
            moving = false;
            feedbackUntil = 0;
            hint = "";
        }
        if (GardenButton(portraitLayout ? new Rect(351,designHeight*.700f,254,designHeight*.055f) : new Rect(611,534,106,58),"Hint",active))
        {
            var step = board.Hint(Vector2Int.RoundToInt(position));
            hint = !step.HasValue ? "Try undoing a push" : "Try " +
                (step==Vector2Int.down ? "W" : step==Vector2Int.up ? "S" : step==Vector2Int.left ? "A" : "D");
        }
        if (GardenButton(portraitLayout ? new Rect(616,designHeight*.700f,254,designHeight*.055f) : new Rect(732,534,106,58),"Restart",active)) ResetBoard();
        if(portraitLayout) DrawTouchControls();
        else
        {
            GardenPanel(new Rect(365,602,345,34),Cream);
            PaperText(new Rect(365,602,345,34),"W A S D    Move     |     E    Push",17);
        }
        if (hint!="" && active)
        {
            var hintRect = portraitLayout ? new Rect(305,designHeight*.607f,350,40) : new Rect(444,492,230,28);
            GardenPanel(hintRect,Deep);
            Label(hintRect,hint,16);
        }
        var overlayMatrix=GUI.matrix;
        if (portraitLayout) GUI.matrix=overlayMatrix*Matrix4x4.Translate(new Vector3(0,designHeight*.5f-330,0));
        if (board.Won && !pushing && Time.unscaledTime>=wonAt) DrawOverlay(true);
        else if (paused) DrawOverlay(false);
        GUI.matrix=overlayMatrix;

        void AddFlower(Vector2 coord,char color,float scale)
        {
            var point = GardenPoint(coord);
            stack.Add((point.y,()=>GardenObject(flowers[color].box,point,(portraitLayout?84:64)*scale,(portraitLayout?78:60)*scale,flowers[color].tint)));
        }
        void AddStation(char key,Vector2 coord)
        {
            var (_,_,texture,color)=flowers[key];
            int count=board.Collected(key);
            int total=board.Totals[key];
            var point = GardenPoint(coord);
            stack.Add((point.y-.2f,()=>{
                if (count==total)
                {
                    var previous=GUI.color;
                    float pulse=.75f+.25f*Mathf.Sin(Time.unscaledTime*3);
                    for(int layer=3;layer>=1;layer--)
                    {
                        float size=62+layer*18;
                        GUI.color=new Color(1,.83f,.32f,.12f*pulse);
                        GUI.DrawTexture(new Rect(point.x-size/2,point.y-40-size/2,size,size),roundDisc);
                    }
                    GUI.color=previous;
                }
                GardenObject(texture,point,portraitLayout?92:72,portraitLayout?96:76,color);
            }));
        }
    }

}


