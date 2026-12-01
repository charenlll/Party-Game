using UnityEditor;
using System.IO;

public static class PartyWebBuild
{
    [MenuItem("Party/Build Web Preview")]
    public static void Build()
    {
        string output = System.Environment.GetEnvironmentVariable("PARTY_WEB_OUTPUT");
        if (string.IsNullOrEmpty(output)) output = "../builds/party-sort-preview";
        var compression = PlayerSettings.WebGL.compressionFormat;
        if (System.Environment.GetEnvironmentVariable("PARTY_STATIC_WEB")=="1")
            PlayerSettings.WebGL.compressionFormat=WebGLCompressionFormat.Disabled;
        UnityEditor.Build.Reporting.BuildReport report;
        try { report = BuildPipeline.BuildPlayer(new[] {"Assets/Scenes/SampleScene.unity"}, output, BuildTarget.WebGL, BuildOptions.None); }
        finally { PlayerSettings.WebGL.compressionFormat=compression; }
        if (report.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
            throw new System.InvalidOperationException("Party WebGL build failed: " + report.summary.result);
        string index = Path.Combine(output,"index.html");
        string style = "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\"><style>html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#242b1d}" +
            "#unity-container{position:fixed!important;left:50%!important;top:50%!important;width:min(100vw,56.25dvh)!important;height:100dvh!important;transform:translate(-50%,-50%)!important}" +
            "#unity-canvas{display:block;width:100%!important;height:100%!important;touch-action:none}" +
            "#unity-footer{display:none!important}</style>";
        File.WriteAllText(index,File.ReadAllText(index).Replace("</head>",style+"</head>"));
    }
}
