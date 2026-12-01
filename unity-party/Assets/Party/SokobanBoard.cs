using System.Linq;
using System.Collections.Generic;
using UnityEngine;

internal sealed class SokobanBoard
{
    static readonly string[][] Levels = {
        new[] {" ######## ","##......##","#.R.R.Rr.#","#........#","#.P......#","#.Y.Y.Yy.#","##......##"," ######## "},
        new[] {" ######## ","##......##","#.R.R..r.#","#..T.....#","#.P.B..b.#","#.Y.Y..y.#","##......##"," ######## "},
        new[] {" ######## ","##......##","#..R...r.#","#.B.T..b.#","#.P...T..#","#.Y.Y..y.#","##.V...v##"," ######## "},
        new[] {" ######## ","##......##","#.R.B..r.#","#.Y.T..b.#","#.P...T..#","#.V.R..y.#","##.....v##"," ######## "},
        new[] {" ######## ","##......##","#.V.R..r.#","#.B.T..b.#","#.P.T....#","#.R.Y..v.#","##.....y##"," ######## "}
    };
    public int Level { get; set; }
    public static int LevelCount => Levels.Length;
    public string[] Layout => Levels[Level];
    public Dictionary<char,Vector2Int> Stations { get; } = new Dictionary<char,Vector2Int>();
    public List<Vector2Int> Trees { get; } = new List<Vector2Int>();
    public Dictionary<Vector2Int,char> Colors { get; private set; }
    public Dictionary<char,int> Totals { get; } = new Dictionary<char,int>();
    public int Collected(char color) => Totals[color]-Colors.Values.Count(value=>value==color);
    public bool WillCollect(Vector2Int box, Vector2Int destination) =>
        Colors.TryGetValue(box,out var color) && Stations[color]==destination;

    public static readonly Vector2Int[] Directions = {Vector2Int.down, Vector2Int.left, Vector2Int.up, Vector2Int.right};
    public Vector2Int Player { get; private set; }
    public HashSet<Vector2Int> Boxes { get; private set; }
    readonly HashSet<Vector2Int> floor = new HashSet<Vector2Int>();
    readonly Stack<(Vector2Int, HashSet<Vector2Int>, Dictionary<Vector2Int,char>)> history = new Stack<(Vector2Int, HashSet<Vector2Int>, Dictionary<Vector2Int,char>)>();
    public int Moves => history.Count;
    public bool Won => Boxes.Count == 0;

    public SokobanBoard() => Reset();

    public void Reset()
    {
        history.Clear();
        floor.Clear();
        Boxes = new HashSet<Vector2Int>();
        Colors = new Dictionary<Vector2Int,char>();
        Stations.Clear();
        Trees.Clear();
        Totals.Clear();
        for (int y = 0; y < Layout.Length; y++)
        for (int x = 0; x < Layout[y].Length; x++)
        {
            var cell = new Vector2Int(x, y);
            char tile = Layout[y][x];
            if (tile == 'T') Trees.Add(cell);
            if (tile == '#' || tile == ' ' || tile == 'T') continue;
            floor.Add(cell);
            if ("RYBV".Contains(tile))
            {
                Boxes.Add(cell);
                Colors.Add(cell,tile);
                Totals.TryGetValue(tile,out var count);
                Totals[tile]=count+1;
            }
            if ("rybv".Contains(tile)) Stations.Add(char.ToUpperInvariant(tile),cell);
            if (tile == 'P') Player = cell;
        }
    }

    public bool IsFloor(Vector2Int cell) => floor.Contains(cell);

    public bool Push(Vector2Int box, Vector2Int direction, Vector2Int start)
    {
        var destination = box + direction;
        if (!Boxes.Contains(box) || !floor.Contains(destination) || Boxes.Contains(destination)) return false;
        bool collect = WillCollect(box,destination);
        history.Push((start, Boxes, Colors));
        Colors = new Dictionary<Vector2Int,char>(Colors);
        char color = Colors[box];
        Colors.Remove(box);
        if (!collect) Colors.Add(destination,color);
        Boxes = new HashSet<Vector2Int>(Boxes);
        Boxes.Remove(box);
        if (!collect) Boxes.Add(destination);
        Player = box;
        return true;
    }

    public void Undo()
    {
        if (history.Count > 0) (Player, Boxes, Colors) = history.Pop();
    }

    public Vector2Int? Hint(Vector2Int position)
    {
        // Search walking and single-box routes while keeping the other boxes fixed.
        foreach (var box in Boxes.OrderBy(cell => Mathf.Abs(Stations[Colors[cell]].x-cell.x)))
        {
            var station = Stations[Colors[box]];
            var other = new HashSet<Vector2Int>(Boxes);
            other.Remove(box);
            var pending = new Queue<(Vector2Int player, Vector2Int box, Vector2Int first)>();
            var visited = new HashSet<(Vector2Int,Vector2Int)>();
            pending.Enqueue((position,box,Vector2Int.zero));
            while (pending.Count > 0)
            {
                var state = pending.Dequeue();
                if (!visited.Add((state.player,state.box))) continue;
                if (state.box == station) return state.first;
                foreach (var direction in Directions)
                {
                    var next = state.player+direction;
                    if (!floor.Contains(next) || other.Contains(next)) continue;
                    var moved = next == state.box ? next+direction : state.box;
                    if (!floor.Contains(moved) || other.Contains(moved)) continue;
                    pending.Enqueue((next,moved,state.first == Vector2Int.zero ? direction : state.first));
                }
            }
        }
        return null;
    }
}
