# Party Game · Garden Sort

这个项目包含一个本地角色工坊和一个 Unity WebGL 游戏。绯川是完整的示例角色，Garden Sort 提供五个花箱归集关卡。

[在线试玩](https://charenlll.github.io/Party-Game/games.html) · [角色制作演示](https://charenlll.github.io/Party-Game/library.html?demo) · [角色库](https://charenlll.github.io/Party-Game/library.html)

## 动态角色如何生成

从一张定妆原图出发，先校准角色朝向，再用同一套骨架动作渲染移动序列。待机和结算表情沿用定妆立绘，最后在工坊把各类素材校准、命名并发布给游戏。

| 阶段 | 输入与操作 | 产出 |
| --- | --- | --- |
| 00 定妆 | 选择参考图，把定妆请求交给本地 Codex，确认发型、服装、配色和不对称配件 | 高清定妆 PNG |
| 01 方向校准 | 以定妆原图为准，独立生成八个方向的静态稿，逐张核对造型和配件归属 | 正、左前、左、左后、背、右后、右、右前的八张图 |
| 02 模型转像素 | 在 Tripo 生成模型，导出带骨架、走路和奔跑动作的 FBX 与贴图。用 Blender 固定正交镜头、光照和脚底基准，旋转视角独立渲染八向 | 透明走路和奔跑图集各一张，每张八行、每向十六帧，每格 192×192 |
| 03 状态精灵图 | 以定妆原图生成待机、胜利、失败，或手动导入十二帧 PNG 图集。分别确认可用帧区间和播放速度 | 三组状态动画与各自的播放配置 |
| 04 综合验收与保存 | 在草地上用 WASD 检查八向动作、走跑切换和停步，选定八向共用的行走停止帧，再命名并保存角色 | 可供工坊和游戏读取的已发布角色配置 |

走跑图集都使用统一画布和构图，每个方向按同一时间表采样完整循环。末帧保留回到首帧前的最后一个采样姿态。游戏使用角色保存的停止帧作为站姿和重新起步的起点，再继续循环；八向静态稿用于校准造型。状态图集保留独立的起止帧、FPS 和播放方式，方便工坊预览和游戏结算读取。

<details>
<summary>查看绯川的完整工坊截图</summary>

![绯川的定妆、八向校准、模型渲染、状态预览和保存流程](docs/character-workflow.png)

</details>

## 本地运行

1. 安装 Node.js。Windows 双击 `启动工作台.cmd`，也可以从仓库根目录运行 `node character-server.cjs`。
2. 打开 [本地角色工坊](http://127.0.0.1:8767/)。生成新角色需要本地生成工具，模型渲染使用 Blender，PNG 校验需要 Python 3 和 Pillow。
3. 打开 [本地游戏工坊](http://127.0.0.1:8767/games.html)，选择角色与关卡。电脑用 WASD 移动、E 推箱，竖屏也可用摇杆和 Push 按钮。

网页分享版可直接预览已发布素材。游戏本地通过 `GET /api/characters` 读取发布记录，分享版使用静态角色目录。示例资源在 `examples/characters`，生成过程中的任务文件由本地工作台管理。

如需重建游戏，用装有 WebGL Build Support 的 Unity 2022.3 打开 `unity-party`，选择 **Party → Build Web Preview**。输出目录为 `builds/party-sort-preview`。

代码采用 MIT 许可，美术资源范围见 [ASSETS.md](ASSETS.md)。
