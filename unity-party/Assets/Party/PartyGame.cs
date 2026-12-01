using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

public sealed partial class PartyGame : MonoBehaviour
{
    [Serializable] sealed class Resource
    {
        public string url;
        public int frameSize, frameCount, durationMs, first, last, fps;
        public string[] directions;
    }
    [Serializable] sealed class Motion { public Resource walk; }
    [Serializable] sealed class States { public Resource win; }
    [Serializable] sealed class Resources { public Resource portrait; public Motion motion; public States states; }
    [Serializable] sealed class Character { public string id, name; public int walkStopFrame; public Resources resources; }
    const string CharacterId = "6cb5667f-1035-4df8-a00e-299d50bc1d5a";
    readonly SokobanBoard board = new SokobanBoard();
    [Serializable] sealed class CharacterList { public Character[] characters; }
    bool openedFromWorkshop;
    Uri staticCatalog;
    Character character;
    readonly List<Character> roster = new List<Character>();
    int rosterIndex;
    bool loadingCharacter, collecting;
    char pushedColor;
    Texture2D lake, sortPath, redFlower, yellowFlower, redStation, yellowStation;
    string origin;
    Texture2D portrait, walk, victory, floor, wall;
    Font labelFont;
    bool playing, paused, settingsOpen;
    bool soundEnabled;
    Vector2 position, velocity, pushStart, pushAligned, pushEnd;
    Vector2Int pushFrom, pushTo;
    readonly Stack<Vector2> prePushPositions = new Stack<Vector2>();
    float pushTime, walkPhase, wonAt, feedbackUntil, blockedUntil;
    Vector2Int feedbackCell;
    bool pushing, moving;
    float levelTime, walkedDistance;
    AudioClip goalSound;
    Texture2D wood, buttonFace, buttonHover, buttonPressed, buttonDisabled, primary;
    readonly Dictionary<string, Texture2D> icons = new Dictionary<string, Texture2D>();
    GUIStyle buttonStyle;
    string facing = "front", hint = "", status = "Loading character...";

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot() => new GameObject("Party Game").AddComponent<PartyGame>();

    IEnumerator Start()
    {
        labelFont = UnityEngine.Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        soundEnabled = PlayerPrefs.GetInt("PartySoundEnabled",1) == 1;
        floor = Art("Paving") ?? Tile(0);
        wall = Art("Stone") ?? Tile(1);
        wood = Art("Wood");
        buttonFace = Art("Button");
        buttonHover = Art("ButtonHover");
        buttonPressed = Art("ButtonPressed");
        buttonDisabled = Art("ButtonDisabled");
        primary = Art("Primary");
        foreach (string icon in new[] {"Reset","Undo","Hint","Pause"}) icons[icon] = Art(icon);
        ResetBoard();
        LoadSortArt();
        sortPath = UnityEngine.Resources.Load<Texture2D>("Sort/Path");
        redFlower = UnityEngine.Resources.Load<Texture2D>("Sort/RedBox");
        yellowFlower = UnityEngine.Resources.Load<Texture2D>("Sort/YellowBox");
        redStation = UnityEngine.Resources.Load<Texture2D>("Sort/RedStation");
        yellowStation = UnityEngine.Resources.Load<Texture2D>("Sort/YellowStation");
        origin = Application.isEditor ? "http://127.0.0.1:8767"
            : new Uri(Application.absoluteURL).GetLeftPart(UriPartial.Authority);
        string preferredId = CharacterId;
        if (!Application.isEditor && Uri.TryCreate(Application.absoluteURL,UriKind.Absolute,out var launch))
        {
            if (!launch.IsLoopback) staticCatalog=new Uri(launch,"../../catalog.json");
            foreach (var parameter in launch.Query.TrimStart('?').Split('&'))
            {
                var pair=parameter.Split(new[] {'='},2);
                if(pair.Length!=2) continue;
                if(pair[0]=="from") openedFromWorkshop = pair[1]=="workshop";
                if(pair[0]=="character" && Guid.TryParseExact(pair[1],"D",out var selected)) preferredId=selected.ToString();
            }
        }
        using (var req = UnityWebRequest.Get(staticCatalog?.AbsoluteUri ?? origin+"/api/characters"))
        {
            yield return req.SendWebRequest();
            if (req.result == UnityWebRequest.Result.Success)
            {
                var list = JsonUtility.FromJson<CharacterList>(req.downloadHandler.text);
                if (list?.characters != null) roster.AddRange(list.characters);
            }
        }
        if (roster.Count == 0 && staticCatalog == null)
        {
            using (var req = UnityWebRequest.Get(origin + "/api/characters/" + CharacterId))
            {
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success)
                    roster.Add(JsonUtility.FromJson<Character>(req.downloadHandler.text));
            }
        }
        if (roster.Count>0) yield return SelectCharacter(Mathf.Max(0,roster.FindIndex(item=>item.id==preferredId)));
        else status = "Character unavailable";
    }

    IEnumerator SelectCharacter(int index)
    {
        loadingCharacter = true;
        rosterIndex = index;
        character = roster[index];
        status = "Loading character...";
        foreach (var texture in new[] {portrait,walk,victory}) if (texture != null) Destroy(texture);
        portrait = walk = victory = null;
        yield return LoadArt(character.resources?.portrait, img => portrait = img);
        yield return LoadArt(character.resources?.motion?.walk, img => walk = img);
        yield return LoadArt(character.resources?.states?.win, img => victory = img);
        status = walk != null && portrait != null ? "" : "Some character art is unavailable";
        loadingCharacter = false;
    }

    IEnumerator LoadArt(Resource resource, Action<Texture2D> assign)
    {
        if (resource == null || string.IsNullOrEmpty(resource.url)) yield break;
        using (var request = UnityWebRequestTexture.GetTexture(staticCatalog == null ? origin+resource.url : new Uri(staticCatalog,resource.url).AbsoluteUri))
        {
            yield return request.SendWebRequest();
            if (request.result != UnityWebRequest.Result.Success) yield break;
            var texture = DownloadHandlerTexture.GetContent(request);
            texture.filterMode = FilterMode.Point;
            assign(texture);
        }
    }

    static Texture2D Tile(int kind)
    {
        var texture = new Texture2D(32, 32, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point };
        for (int y = 0; y < 32; y++)
        for (int x = 0; x < 32; x++)
        {
            bool edge = x == 0 || x == 31 || y == 0 || y == 31;
            float noise = ((x * 13 + y * 7) % 11 - 5) / 320f;
            Color color;
            if (kind == 0) color = edge ? new Color(.73f,.57f,.39f) : new Color(.92f,.78f,.57f);
            else if (kind == 1)
            {
                bool mortar = y % 9 == 0 || (x + (y / 9 % 2) * 8) % 16 == 0;
                color = mortar || edge ? new Color(.36f,.28f,.26f) : y < 9 ? new Color(.52f,.43f,.40f) : new Color(.70f,.60f,.54f);
            }
            else if (kind == 2)
            {
                bool brace = Mathf.Abs(x - y) < 3 || Mathf.Abs(x + y - 31) < 3;
                color = edge ? new Color(.32f,.16f,.06f) : brace || x < 4 || y > 27 || x > 27 || y < 4
                    ? new Color(.95f,.62f,.27f) : new Color(.61f,.32f,.12f);
            }
            else
            {
                float distance = Vector2.Distance(new Vector2(x,y),new Vector2(15.5f,15.5f));
                color = (distance >= 8 && distance <= 12) || distance < 4 ? new Color(.79f,.24f,.12f) : Color.clear;
            }
            if (color.a > 0) { color.r += noise; color.g += noise; color.b += noise; }
            texture.SetPixel(x,y,color);
        }
        texture.Apply();
        return texture;
    }

    static Texture2D Art(string name)
    {
        var texture = UnityEngine.Resources.Load<Texture2D>("CourtyardArt/" + name);
        if (texture != null) texture.filterMode = FilterMode.Point;
        return texture;
    }

    bool CanOccupy(Vector2 point)
    {
        const float radius = .23f;
        for(int i=0;i<Boundary.Length;i++)
        {
            var a=Boundary[i];
            var edge=Boundary[(i+1)%Boundary.Length]-a;
            var offset=point-a;
            if(edge.x*offset.y-edge.y*offset.x < radius*edge.magnitude) return false;
        }
        for (int y = Mathf.FloorToInt(point.y-radius+.5f); y <= Mathf.FloorToInt(point.y+radius+.5f); y++)
        for (int x = Mathf.FloorToInt(point.x-radius+.5f); x <= Mathf.FloorToInt(point.x+radius+.5f); x++)
        {
            var cell = new Vector2Int(x,y);
            if (!board.IsFloor(cell) || board.Boxes.Contains(cell)) return false;
        }
        return true;
    }

    bool NearbyBox(out Vector2Int box, out Vector2Int direction)
    {
        box = direction = Vector2Int.zero;
        float best = float.PositiveInfinity;
        foreach (var cell in board.Boxes)
        {
            Vector2 offset = (Vector2) cell - position;
            bool horizontal = Mathf.Abs(offset.x) >= Mathf.Abs(offset.y);
            var along = horizontal ? new Vector2Int((int)Mathf.Sign(offset.x),0)
                : new Vector2Int(0,(int)Mathf.Sign(offset.y));
            float distance = Vector2.Dot(offset,along);
            float lateral = Mathf.Abs(horizontal ? offset.y : offset.x);
            if (distance < .70f || distance > .97f || lateral > .43f || offset.sqrMagnitude >= best) continue;
            if (Array.IndexOf(new[] {"front","front_left","left","back_left","back","back_right","right","front_right"},facing) is int row && row >= 0)
            {
                float angle = row * Mathf.PI / 4f;
                if (Vector2.Dot(along,new Vector2(-Mathf.Sin(angle),Mathf.Cos(angle))) < .6f) continue;
            }
            var aligned = (Vector2)cell-(Vector2)along*.76f;
            if (!CanOccupy(aligned)) continue;
            box = cell;
            direction = along;
            best = offset.sqrMagnitude;
        }
        return best < float.PositiveInfinity;
    }

    void Update()
    {
        if (!playing) return;
        if (Input.GetKeyDown(KeyCode.Escape) && (!board.Won || pushing))
        {
            if (settingsOpen) settingsOpen = false;
            else paused = !paused;
        }
        if (paused || settingsOpen) return;
        float dt = Mathf.Min(Time.unscaledDeltaTime,.05f);
        if (!board.Won || pushing) levelTime += dt;
        if (pushing)
        {
            pushTime += dt;
            float align = Mathf.SmoothStep(0,1,pushTime/.11f);
            float advance = Mathf.SmoothStep(0,1,(pushTime-.11f)/.30f);
            position = pushTime < .11f ? Vector2.Lerp(pushStart,pushAligned,align) : Vector2.Lerp(pushAligned,pushEnd,advance);
            walkPhase += dt;
            if (pushTime >= .41f)
            {
                pushing = false;
                if (collecting)
                {
                    feedbackCell = pushTo;
                    feedbackUntil = Time.unscaledTime+.45f;
                    if (soundEnabled) GetComponent<AudioSource>().PlayOneShot(goalSound,.30f);
                }
                if (board.Won) wonAt = Time.unscaledTime+.26f;
            }
            return;
        }
        if (board.Won) return;
        ReadTouchControls();
        var input = new Vector2((Input.GetKey(KeyCode.D)?1:0)-(Input.GetKey(KeyCode.A)?1:0),
            (Input.GetKey(KeyCode.S)?1:0)-(Input.GetKey(KeyCode.W)?1:0));
        if (input == Vector2.zero) input = touchDirection;
        if (input != Vector2.zero) facing = DirectionName(input);
        bool pushRequested = Input.GetKeyDown(KeyCode.E) || touchPush || clickedPush;
        clickedPush = false;
        if (pushRequested && NearbyBox(out var box,out var direction))
        {
            collecting = board.WillCollect(box,box+direction);
            pushedColor = board.Colors[box];
            if (board.Push(box,direction,Vector2Int.RoundToInt(position)))
            {
                prePushPositions.Push(position);
                pushStart = position;
                pushFrom = box;
                pushTo = box + direction;
                pushAligned = (Vector2)box - (Vector2)direction*.76f;
                pushEnd = pushAligned+(Vector2)direction;
                pushTime = 0;
                if (!moving) walkPhase = 0;
                pushing = true;
                facing = DirectionName(direction);
                velocity = Vector2.zero;
                hint = "";
            }
            else
            {
                feedbackCell = box;
                blockedUntil = Time.unscaledTime+.24f;
                hint = "Blocked";
            }
            return;
        }
        velocity = Vector2.MoveTowards(velocity,input.normalized*3.35f,dt*(input==Vector2.zero?24f:19f));
        Vector2 old = position;
        var next = new Vector2(position.x+velocity.x*dt,position.y);
        if (CanOccupy(next)) position = next; else velocity.x = 0;
        next = new Vector2(position.x,position.y+velocity.y*dt);
        if (CanOccupy(next)) position = next; else velocity.y = 0;
        bool wasMoving = moving;
        moving = (position-old).sqrMagnitude > .000001f;
        if (moving) { walkPhase = wasMoving ? walkPhase + dt : 0; walkedDistance += Vector2.Distance(position,old); }
    }

    static string DirectionName(Vector2 direction)
    {
        if (direction.y < 0) return direction.x < 0 ? "back_left" : direction.x > 0 ? "back_right" : "back";
        if (direction.y > 0) return direction.x < 0 ? "front_left" : direction.x > 0 ? "front_right" : "front";
        return direction.x < 0 ? "left" : "right";
    }

    void ResetBoard()
    {
        board.Reset();
        prePushPositions.Clear();
        position = board.Player;
        velocity = Vector2.zero;
        facing = "front";
        paused = pushing = moving = settingsOpen = false;
        levelTime = walkedDistance = 0;
        walkPhase = feedbackUntil = blockedUntil = wonAt = 0;
        hint = "";
    }

    static void Fill(Rect rect, Color color)
    {
        var old = GUI.color;
        GUI.color = color;
        GUI.DrawTexture(rect, Texture2D.whiteTexture);
        GUI.color = old;
    }

    void Panel(Rect rect)
    {
        Fill(rect, new Color(.29f,.15f,.09f));
        rect = new Rect(rect.x+3,rect.y+3,rect.width-6,rect.height-6);
        Fill(rect, new Color(.93f,.69f,.36f));
        var interior = new Rect(rect.x+3,rect.y+3,rect.width-6,rect.height-6);
        Fill(interior,new Color(.43f,.24f,.15f));
        if (wood != null) GUI.DrawTexture(interior,wood);
    }

    GUIStyle Style(GUIStyle basis, int size) => new GUIStyle(basis)
    {
        font = labelFont, fontSize = size, alignment = TextAnchor.MiddleCenter,
        fontStyle = FontStyle.Bold
    };

    void Label(Rect rect, string copy, int size)
    {
        var style = Style(GUI.skin.label,size);
        style.normal.textColor = new Color(1f,.94f,.81f);
        GUI.Label(rect,copy,style);
    }

    bool Button(Rect rect, string copy, bool enabled = true)
    {
        if (buttonStyle == null)
        {
            buttonStyle = Style(GUI.skin.button,19);
            buttonStyle.border = new RectOffset(10,10,10,10);
            foreach (var state in new[] {buttonStyle.normal,buttonStyle.hover,buttonStyle.active,buttonStyle.focused})
                state.textColor = new Color(1f,.94f,.81f);
        }
        bool prominent = copy == "Reset" || copy == "Play Level 01";
        buttonStyle.normal.background = enabled ? (prominent ? primary : buttonFace) : buttonDisabled;
        buttonStyle.hover.background = enabled ? buttonHover : buttonDisabled;
        buttonStyle.active.background = enabled ? buttonPressed : buttonDisabled;
        buttonStyle.focused.background = buttonStyle.normal.background;
        var original = GUI.enabled;
        GUI.enabled = enabled;
        bool hasIcon = icons.TryGetValue(copy,out var icon) && icon != null;
        buttonStyle.contentOffset = hasIcon ? new Vector2(12,0) : Vector2.zero;
        bool clicked = GUI.Button(rect,copy,buttonStyle);
        GUI.enabled = original;
        if (hasIcon) GUI.DrawTexture(new Rect(rect.x+13,rect.center.y-10,20,20),icon);
        return clicked;
    }

    static void Frame(Texture2D image, Resource resource, Rect target, int frame, int row)
    {
        float w = (float)resource.frameSize / image.width, h = (float)resource.frameSize / image.height;
        GUI.DrawTextureWithTexCoords(target,image,new Rect(frame*w,1-(row+1)*h,w,h));
    }

    void OnGUI()
    {
        Fill(new Rect(0,0,Screen.width,Screen.height), new Color(.17f,.24f,.13f));
        portraitLayout = Screen.height > Screen.width;
        var backdrop = portraitLayout && portraitGarden != null ? portraitGarden : gardenGrass;
        if (backdrop != null) GUI.DrawTexture(new Rect(0,0,Screen.width,Screen.height),backdrop,portraitLayout ? ScaleMode.StretchToFill : ScaleMode.ScaleAndCrop);
        float scale = Mathf.Min(Screen.width / 960f, Screen.height / (portraitLayout ? 1430f : 660f));
        designHeight = Screen.height/scale;
        var old = GUI.matrix;
        GUI.matrix = Matrix4x4.TRS(new Vector3((Screen.width-960*scale)/2,portraitLayout ? 0 : (Screen.height-660*scale)/2,0),
            Quaternion.identity,new Vector3(scale,scale,1));
        if (playing) DrawSort();
        else DrawSortLobby();
        GUI.matrix = old;
    }

    void DrawSortLobby()
    {
        DrawGardenBackground();
        DrawSortTitle();
        if(openedFromWorkshop && GardenButton(portraitLayout ? new Rect(32,designHeight*.027f,160,designHeight*.05f) : new Rect(37,39,104,45),"Back"))
            OpenWorkshop();
        var menuMatrix = GUI.matrix;
        if(portraitLayout) GUI.matrix = menuMatrix * Matrix4x4.Translate(new Vector3(0,designHeight*.5f-360,0));
        GardenPanel(new Rect(156,133,313,414),new Color(.79f,.64f,.44f));
        GardenPanel(new Rect(492,133,313,414),new Color(.79f,.64f,.44f));
        GardenPanel(new Rect(219,160,213,45),Cream);
        PaperText(new Rect(219,160,213,45),"Your Character",22);
        if (portrait != null)
        {
            float height = Mathf.Min(266f,248f*portrait.height/portrait.width);
            float width = height*portrait.width/portrait.height;
            GardenObject(portrait,new Vector2(313,475),width,height,Deep);
        }
        else Label(new Rect(183,262,285,42),status,16);
        if (roster.Count>1)
        {
            if (GardenButton(new Rect(196,450,44,40),"<",!loadingCharacter))
                StartCoroutine(SelectCharacter((rosterIndex+roster.Count-1)%roster.Count));
            if (GardenButton(new Rect(410,450,44,40),">",!loadingCharacter))
                StartCoroutine(SelectCharacter((rosterIndex+1)%roster.Count));
        }
        GardenObject(redFlower,new Vector2(649,327),121,118,Red);
        GardenPanel(new Rect(532,365,234,48),Cream);
        PaperText(new Rect(573,365,152,48),$"Level {board.Level+1:00} / {SokobanBoard.LevelCount:00}",21);
        if (GardenButton(new Rect(536,370,38,38),"<",board.Level>0)) board.Level--;
        if (GardenButton(new Rect(724,370,38,38),">",board.Level+1<SokobanBoard.LevelCount)) board.Level++;
        if (GardenButton(new Rect(532,456,234,58), $"Play Level {board.Level+1:00}",!loadingCharacter))
        {
            ResetBoard();
            playing = true;
        }
        GUI.matrix = menuMatrix;
    }

#if UNITY_WEBGL && !UNITY_EDITOR
    [System.Runtime.InteropServices.DllImport("__Internal")]
    static extern void OpenGardenWorkshop();
#endif

    void OpenWorkshop()
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        OpenGardenWorkshop();
#else
        Application.OpenURL(origin+"/games.html");
#endif
    }

    void ReturnToMenu()
    {
        ResetBoard();
        playing = false;
        if(openedFromWorkshop) OpenWorkshop();
    }

    void DrawSettings()
    {
        Fill(new Rect(0,0,960,660),new Color(0,0,0,.68f));
        Panel(new Rect(276,206,408,242));
        Label(new Rect(276,219,408,48),"SETTINGS",30);
        if (Button(new Rect(324,284,312,54),soundEnabled ? "Sound: On" : "Sound: Off"))
        {
            soundEnabled = !soundEnabled;
            PlayerPrefs.SetInt("PartySoundEnabled",soundEnabled ? 1 : 0);
            PlayerPrefs.Save();
        }
        if (Button(new Rect(367,364,226,52),"Resume")) settingsOpen = false;
    }

    void DrawOverlay(bool won)
    {
        Fill(new Rect(0,0,960,660),new Color(0,0,0,.68f));
        GoldPanel(new Rect(237,116,486,428));
        var banner=new Rect(258,134,444,68);
        if (referenceTitle!=null) GUI.DrawTexture(banner,referenceTitle);
        else GardenPanel(banner,Cream);
        PaperText(new Rect(275,143,410,48),won ? $"LEVEL {board.Level+1:00} COMPLETE" : "PAUSED",28);
        var resource = character?.resources?.states?.win;
        if (won && victory != null && resource.frameCount>0 && resource.frameSize>0)
        {
            int first = Mathf.Clamp(resource.first,1,resource.frameCount);
            int last = Mathf.Clamp(resource.last,first,resource.frameCount);
            int frame = Mathf.Min(last,first+Mathf.FloorToInt((Time.unscaledTime-wonAt)*Mathf.Max(1,resource.fps)));
            Frame(victory,resource,new Rect(365,204,230,230),frame-1,0);
        }
        if (GardenButton(new Rect(260,451,210,59),won ? (board.Level+1<SokobanBoard.LevelCount ? "Next Level" : "Play Again") : "Resume"))
        {
            if (won)
            {
                board.Level = (board.Level+1)%SokobanBoard.LevelCount;
                ResetBoard();
            }
            else paused = false;
        }
        if (GardenButton(new Rect(490,451,210,59),"Back to Lobby")) ReturnToMenu();
    }
}
