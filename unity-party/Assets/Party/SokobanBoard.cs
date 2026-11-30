using System.Linq;
using System.Collections.Generic;
using UnityEngine;

internal sealed class SokobanBoard
{
    static readonly string[] SortLayout = {
        " ######## ",
        "##......##",
        "#.R.R.Rr.#",
        "#........#",
        "#.P......#",
        "#.Y.Y.Yy.#",
        "##......##",
        " ######## "
    };
    public Vector2Int RedStation { get; private set; }
    public Vector2Int YellowStation { get; private set; }
    public HashSet<Vector2Int> Reds { get; private set; }
    public int RedCount => 3-Reds.Count;
    public int YellowCount => 3-(Boxes.Count-Reds.Count);
    public bool WillCollect(Vector2Int box, Vector2Int destination) =>
        destination == (Reds.Contains(box) ? RedStation : YellowStation);

    public string[] Layout => SortLayout;

    public static readonly Vector2Int[] Directions = {Vector2Int.down, Vector2Int.left, Vector2Int.up, Vector2Int.right};
    public Vector2Int Player { get; private set; }
    public HashSet<Vector2Int> Boxes { get; private set; }
    readonly HashSet<Vector2Int> floor = new HashSet<Vector2Int>();
    readonly Stack<(Vector2Int, HashSet<Vector2Int>, HashSet<Vector2Int>)> history = new Stack<(Vector2Int, HashSet<Vector2Int>, HashSet<Vector2Int>)>();
    public int Moves => history.Count;
    public bool Won => Boxes.Count == 0;

    public SokobanBoard() => Reset();

    public void Reset()
    {
        history.Clear();
        floor.Clear();
        Boxes = new HashSet<Vector2Int>();
        Reds = new HashSet<Vector2Int>();
        for (int y = 0; y < Layout.Length; y++)
        for (int x = 0; x < Layout[y].Length; x++)
        {
            var cell = new Vector2Int(x, y);
            char tile = Layout[y][x];
            if (tile == '#' || tile == ' ') continue;
            floor.Add(cell);
            if (tile == 'R' || tile == 'Y') Boxes.Add(cell);
            if (tile == 'R') Reds.Add(cell);
            if (tile == 'r') RedStation = cell;
            if (tile == 'y') YellowStation = cell;
            if (tile == 'P') Player = cell;
        }
    }

    public bool IsFloor(Vector2Int cell) => floor.Contains(cell);

    public bool Push(Vector2Int box, Vector2Int direction, Vector2Int start)
    {
        var destination = box + direction;
        if (!Boxes.Contains(box) || !floor.Contains(destination) || Boxes.Contains(destination)) return false;
        bool collect = WillCollect(box,destination);
        history.Push((start, Boxes, Reds));
        Reds = new HashSet<Vector2Int>(Reds);
        if (Reds.Remove(box) && !collect) Reds.Add(destination);
        Boxes = new HashSet<Vector2Int>(Boxes);
        Boxes.Remove(box);
        if (!collect) Boxes.Add(destination);
        Player = box;
        return true;
    }

    public void Undo()
    {
        if (history.Count > 0) (Player, Boxes, Reds) = history.Pop();
    }

    public Vector2Int? Hint(Vector2Int position)
    {
        // Search walking and single-box routes while keeping the other boxes fixed.
        foreach (var box in Boxes.OrderBy(cell => Mathf.Abs((Reds.Contains(cell) ? RedStation.x : YellowStation.x)-cell.x)))
        {
            var station = Reds.Contains(box) ? RedStation : YellowStation;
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
