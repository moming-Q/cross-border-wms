$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\docs\reports\diagrams'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-Canvas([int]$w, [int]$h) {
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::White)
    return @{ Bmp = $bmp; G = $g }
}

function C([string]$hex) {
    return [System.Drawing.ColorTranslator]::FromHtml($hex)
}

function New-RoundRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

function Draw-RoundBox($g, [float]$x, [float]$y, [float]$w, [float]$h, [float]$r, [string]$fillHex, [string]$strokeHex, [float]$strokeW = 1.8) {
    $path = New-RoundRectPath $x $y $w $h $r
    $brush = New-Object System.Drawing.SolidBrush((C $fillHex))
    $pen = New-Object System.Drawing.Pen((C $strokeHex), $strokeW)
    $g.FillPath($brush, $path)
    $g.DrawPath($pen, $path)
    $brush.Dispose(); $pen.Dispose(); $path.Dispose()
}

function Draw-Text($g, [string]$text, [float]$x, [float]$y, [float]$w, [float]$h, [float]$size, [string]$colorHex, [bool]$bold = $false, [string]$align = 'Center', [string]$valign = 'Center', [string]$fontName = 'Microsoft YaHei') {
    $rendered = $text.Replace('\n', [Environment]::NewLine)
    $style = if ($bold) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }
    $font = New-Object System.Drawing.Font($fontName, $size, $style)
    $brush = New-Object System.Drawing.SolidBrush((C $colorHex))
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::$align
    $sf.LineAlignment = [System.Drawing.StringAlignment]::$valign
    $rect = New-Object System.Drawing.RectangleF($x, $y, $w, $h)
    $g.DrawString($rendered, $font, $brush, $rect, $sf)
    $font.Dispose(); $brush.Dispose(); $sf.Dispose()
}

function Draw-Arrow($g, [float]$x1, [float]$y1, [float]$x2, [float]$y2, [string]$colorHex = '#334155', [float]$w = 2.0, [bool]$dashed = $false, [bool]$bothEnds = $false) {
    $pen = New-Object System.Drawing.Pen((C $colorHex), $w)
    if ($dashed) { $pen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash }
    $cap = New-Object System.Drawing.Drawing2D.AdjustableArrowCap(5, 6, $true)
    $pen.CustomEndCap = $cap
    if ($bothEnds) { $pen.CustomStartCap = $cap }
    $g.DrawLine($pen, $x1, $y1, $x2, $y2)
    $pen.Dispose(); $cap.Dispose()
}

function Draw-Header($g, [int]$w, [string]$title, [string]$subtitle) {
    $band = New-Object System.Drawing.SolidBrush((C '#0F172A'))
    $g.FillRectangle($band, 0, 0, $w, 92)
    $accent = New-Object System.Drawing.SolidBrush((C '#2563EB'))
    $g.FillRectangle($accent, 0, 88, $w, 4)
    $band.Dispose(); $accent.Dispose()
    Draw-Text $g $title 32 14 ($w - 64) 38 19 '#FFFFFF' $true 'Near' 'Center'
    Draw-Text $g $subtitle 32 54 ($w - 64) 26 11 '#CBD5E1' $false 'Near' 'Center'
}

# ==============================================================================
# 1. fig-plan-gantt.png — 项目进度安排甘特图 (1600 x 820)
# ==============================================================================
function Render-Gantt {
    $w = 1600; $h = 820
    $cv = New-Canvas $w $h; $g = $cv.G
    Draw-Header $g $w '跨境电商智能仓储与物流系统（项目 22）— 项目进度安排甘特图' '开发模型：阶段基线驱动的增量迭代模型（4次实验课门禁 + A↔D / B↔C 双人交叉审查）  |  周期：2026-11-27 至 2026-12-17'

    $leftW = 420; $chartX = 468; $chartW = 1098; $topY = 122; $rowH = 66
    $days = @('11/27','11/29','12/01','12/03','12/05','12/07','12/09','12/11','12/13','12/15','12/17')
    $totalSpan = 21.0 # 11/27 (0) to 12/17 (20..21)

    # 表头背景
    Draw-RoundBox $g 24 $topY 424 44 6 '#1E3A8A' '#1E3A8A' 1
    Draw-Text $g 'WBS 任务编号、名称与负责人' 36 $topY 400 44 12 '#FFFFFF' $true 'Near' 'Center'
    Draw-RoundBox $g $chartX $topY $chartW 44 6 '#EFF6FF' '#BFDBFE' 1.2

    $gridPen = New-Object System.Drawing.Pen((C '#E2E8F0'), 1)
    $gridPen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dot
    for ($i = 0; $i -lt $days.Count; $i++) {
        $dx = $chartX + 26 + ($i * 2.0 / $totalSpan) * ($chartW - 44)
        Draw-Text $g $days[$i] ($dx - 28) $topY 56 44 10.2 '#1E3A8A' $true 'Center' 'Center'
        if ($i -gt 0) {
            $g.DrawLine($gridPen, $dx, $topY + 44, $dx, $topY + 44 + 8 * $rowH)
        }
    }
    $gridPen.Dispose()

    $tasks = @(
        @{ id='T-01'; name='项目起步、Git 审查与冻结契约'; owner='亓晟泽（全员）'; s=0; e=1.5; c='#2563EB'; bg='#DBEAFE'; tag='阶段0 建仓冻结' },
        @{ id='T-02'; name='实验1：开发计划、甘特图与 SRS 编制'; owner='亓晟泽（统稿）'; s=1.0; e=5.0; c='#0284C7'; bg='#E0F2FE'; tag='门禁1：需求18条冻结' },
        @{ id='T-03'; name='实验2：概要设计（架构/7表/接口/安全）'; owner='全员（A/B/C/D）'; s=1.5; e=5.5; c='#0D9488'; bg='#CCFBF1'; tag='门禁2：8模块7表互审' },
        @{ id='T-04'; name='实验3：详细设计（UNIT-01~08 算法）'; owner='张博文（统稿）'; s=5.5; e=9.0; c='#7C3AED'; bg='#EDE9FE'; tag='门禁3：伪代码与边界推演' },
        @{ id='T-05'; name='增量1：SQLite 7表、后端核心与 RBAC'; owner='张博文 / 亓晟泽'; s=9.0; e=12.5; c='#1D4ED8'; bg='#DBEAFE'; tag='分仓/运费/8步/风控' },
        @{ id='T-06'; name='增量2：华为云双函数与免费直调上线'; owner='宣思羽 / 亓晟泽'; s=10.0; e=14.0; c='#059669'; bg='#D1FAE5'; tag='cn-north-4 实机0元上线' },
        @{ id='T-07'; name='增量2：Vue 3 三角色工作台与 CSV 导出'; owner='王雨柔'; s=10.5; e=14.0; c='#EA580C'; bg='#FFEDD5'; tag='分列展示 + 15组基线测试' },
        @{ id='T-08'; name='队友 PR 加固、全量安全审计与终稿封板'; owner='王雨柔 / 亓晟泽'; s=14.0; e=21.0; c='#D97706'; bg='#FEF3C7'; tag='d19d017 + 18组测试 + 图文终稿' }
    )

    for ($idx = 0; $idx -lt $tasks.Count; $idx++) {
        $t = $tasks[$idx]
        $ry = $topY + 48 + $idx * $rowH
        $rowBg = if ($idx % 2 -eq 0) { '#FFFFFF' } else { '#F8FAFC' }
        $rb = New-Object System.Drawing.SolidBrush((C $rowBg))
        $g.FillRectangle($rb, 24, $ry, $w - 48, $rowH - 4)
        $rb.Dispose()
        $sep = New-Object System.Drawing.Pen((C '#E2E8F0'), 1)
        $g.DrawLine($sep, 24, $ry + $rowH - 4, $w - 24, $ry + $rowH - 4)
        $sep.Dispose()

        Draw-Text $g ("$($t.id)  $($t.name)") 34 ($ry + 6) 406 28 11 '#0F172A' $true 'Near' 'Center'
        Draw-Text $g ("负责：$($t.owner)") 34 ($ry + 34) 406 22 9.5 '#64748B' $false 'Near' 'Center'

        $bx = $chartX + 26 + ($t.s / $totalSpan) * ($chartW - 44)
        $bw = [Math]::Max((($t.e - $t.s) / $totalSpan) * ($chartW - 44), 40)
        Draw-RoundBox $g $bx ($ry + 12) $bw 38 7 $t.bg $t.c 2.0
        $barAccent = New-Object System.Drawing.SolidBrush((C $t.c))
        $g.FillRectangle($barAccent, $bx + 2, $ry + 14, 7, 34)
        $barAccent.Dispose()
        if ($bw -ge 165) {
            Draw-Text $g $t.tag ($bx + 14) ($ry + 12) ($bw - 20) 38 9.8 '#0F172A' $true 'Near' 'Center'
        } else {
            Draw-Text $g $t.tag ($bx + $bw + 8) ($ry + 12) 220 38 9.5 '#334155' $true 'Near' 'Center'
        }
    }

    # 里程碑菱形标记
    $milestones = @(
        @{ day=13.6; label='M1: v1.0-baseline & 华为云实机联调 (12/10)'; color='#059669' },
        @{ day=15.0; label='M2: 王雨柔 PR 权限加固合入 (12/11)'; color='#7C3AED' },
        @{ day=20.6; label='M3: 18组验收全过 & 4份图文报告封板 (12/17)'; color='#DC2626' }
    )
    $msY = $topY + 48 + 8 * $rowH + 22
    Draw-RoundBox $g 24 ($msY - 8) ($w - 48) 82 8 '#F8FAFC' '#CBD5E1' 1.2
    Draw-Text $g '关键基线里程碑与评审门禁：' 38 $msY 280 26 11 '#0F172A' $true 'Near' 'Center'

    $mx = 42
    foreach ($m in $milestones) {
        [System.Drawing.PointF[]]$pts = @(
            (New-Object System.Drawing.PointF -ArgumentList ([float]($mx + 8)), ([float]($msY + 34))),
            (New-Object System.Drawing.PointF -ArgumentList ([float]($mx + 16)), ([float]($msY + 42))),
            (New-Object System.Drawing.PointF -ArgumentList ([float]($mx + 8)), ([float]($msY + 50))),
            (New-Object System.Drawing.PointF -ArgumentList ([float]$mx), ([float]($msY + 42)))
        )
        $mb = New-Object System.Drawing.SolidBrush((C $m.color))
        $g.FillPolygon($mb, $pts)
        $mb.Dispose()
        Draw-Text $g $m.label ($mx + 22) ($msY + 29) 460 28 10.2 '#1E293B' $true 'Near' 'Center'
        $mx += 500
    }

    $cv.Bmp.Save((Join-Path $outDir 'fig-plan-gantt.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $cv.Bmp.Dispose()
}

# ==============================================================================
# 2. fig-srs-dfd.png — 1层数据流图 DFD (1600 x 860)
# ==============================================================================
function Render-DFD {
    $w = 1600; $h = 860
    $cv = New-Canvas $w $h; $g = $cv.G
    Draw-Header $g $w '跨境电商智能仓储与物流系统 — 1 层数据流图（DFD）' '外部实体（3类用户角色 + 华为云 FunctionGraph） ↔ 7 个核心加工（P1–P7） ↔ 4 类数据存储（D1–D4）严格平衡'

    # 左侧：3个角色外部实体
    $entities = @(
        @{ y=145; title='卖家 (SELLER)'; sub='查双仓库存 / 下单 / 下载明细与导出' },
        @{ y=395; title='仓库人员 (WAREHOUSE)'; sub='称重 / 8步顺序推进 / 标清关异常' },
        @{ y=645; title='运营人员 (OPERATOR)'; sub='处置24h风险单 / 触发云补货 / 导出' }
    )
    foreach ($e in $entities) {
        Draw-RoundBox $g 34 $e.y 245 104 10 '#1E293B' '#0F172A' 2
        Draw-Text $g $e.title 42 ($e.y + 14) 229 32 12 '#FFFFFF' $true 'Center' 'Center'
        Draw-Text $g $e.sub 42 ($e.y + 48) 229 44 9.5 '#CBD5E1' $false 'Center' 'Center'
    }

    # 中部：7 个加工
    Draw-RoundBox $g 360 120 220 92 12 '#EFF6FF' '#2563EB' 2.2
    Draw-Text $g 'P1 认证与 RBAC 鉴权' 368 130 204 28 11.5 '#1E3A8A' $true 'Center' 'Center'
    Draw-Text $g 'bcrypt+JWT / 禁止字段 40301' 368 162 204 38 9.2 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 635 120 230 92 12 '#EFF6FF' '#2563EB' 2.2
    Draw-Text $g 'P2 双仓库存查询与初始化' 643 130 214 28 11.5 '#1E3A8A' $true 'Center' 'Center'
    Draw-Text $g 'CN/US 实时库存 / 开发态重置' 643 162 214 38 9.2 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 360 270 220 102 12 '#ECFDF5' '#059669' 2.2
    Draw-Text $g 'P3 智能分仓与事务下单' 368 282 204 28 11.5 '#065F46' $true 'Center' 'Center'
    Draw-Text $g 'US优先 / CN兜底 / 两仓不足40901' 368 314 204 44 9.2 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 635 270 230 102 12 '#ECFDF5' '#059669' 2.2
    Draw-Text $g 'P4 运费与云端税费核算' 643 282 214 28 11.5 '#065F46' $true 'Center' 'Center'
    Draw-Text $g '计费重×20 + 华为云10%/5%算税' 643 314 214 44 9.2 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 360 440 220 102 12 '#F0FDF4' '#16A34A' 2.2
    Draw-Text $g 'P5 8步物流状态与称重' 368 452 204 28 11.5 '#166534' $true 'Center' 'Center'
    Draw-Text $g '严禁跳步40901 / 锁申报价值40301' 368 484 204 44 9.2 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 635 440 230 102 12 '#FFFBEB' '#D97706' 2.2
    Draw-Text $g 'P6 24h风险地址识别与处置' 643 452 214 28 11.5 '#92400E' $true 'Center' 'Center'
    Draw-Text $g '第3不同买家标风险 / 运营禁取消' 643 484 214 44 9.2 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 485 620 280 112 12 '#F5F3FF' '#7C3AED' 2.2
    Draw-Text $g 'P7 云端幂等补货与安全 CSV 导出' 493 632 264 28 11.5 '#5B21B6' $true 'Center' 'Center'
    Draw-Text $g 'CN/US分仓不合并 · 同日唯一幂等\nUTF-8 BOM + 防公式注入分列导出' 493 664 264 56 9.2 '#334155' $false 'Center' 'Center'

    # 右侧上：数据存储 D1-D4（开口双线风格）
    $stores = @(
        @{ y=130; id='D1'; name='users / warehouses / products / inventory'; sub='用户角色与 CN/US 双仓库存表' },
        @{ y=275; id='D2'; name='orders（订单主表）'; sub='分仓、分列运费/税费、状态与风险标记' },
        @{ y=420; id='D3'; name='logistics_logs（审计日志表）'; sub='建单/称重/推进/清关异常/风控处置留痕' },
        @{ y=565; id='D4'; name='replenishment_suggestions'; sub='UNIQUE(product_id, warehouse_code, suggest_date)' }
    )
    foreach ($s in $stores) {
        $rx = 975; $rw = 320; $rh = 84
        $sb = New-Object System.Drawing.SolidBrush((C '#F8FAFC'))
        $g.FillRectangle($sb, $rx, $s.y, $rw, $rh)
        $sb.Dispose()
        $sp = New-Object System.Drawing.Pen((C '#475569'), 2)
        $g.DrawLine($sp, $rx, $s.y, $rx + $rw, $s.y)
        $g.DrawLine($sp, $rx, $s.y + $rh, $rx + $rw, $s.y + $rh)
        $g.DrawLine($sp, $rx, $s.y, $rx, $s.y + $rh)
        $g.DrawLine($sp, $rx + 46, $s.y, $rx + 46, $s.y + $rh)
        $sp.Dispose()
        Draw-Text $g $s.id $rx $s.y 46 $rh 12 '#0F172A' $true 'Center' 'Center'
        Draw-Text $g $s.name ($rx + 54) ($s.y + 10) ($rw - 60) 28 10 '#0F172A' $true 'Near' 'Center'
        Draw-Text $g $s.sub ($rx + 54) ($s.y + 42) ($rw - 60) 32 8.8 '#475569' $false 'Near' 'Center'
    }

    # 最右侧：华为云外部服务实体
    Draw-RoundBox $g 1350 255 220 380 12 '#FEF2F2' '#DC2626' 2.2
    Draw-Text $g '华为云 FunctionGraph' 1358 272 204 28 11.5 '#991B1B' $true 'Center' 'Center'
    Draw-Text $g '华北-北京四 (cn-north-4)\n0元免费额度' 1358 302 204 36 9.5 '#B91C1C' $false 'Center' 'Center'
    Draw-RoundBox $g 1368 355 184 95 8 '#FFFFFF' '#FCA5A5' 1.5
    Draw-Text $g 'wms-calc-tax' 1372 363 176 26 10.5 '#991B1B' $true 'Center' 'Center'
    Draw-Text $g '关税10% + 增值税5%\nInvokeFunction 直调' 1372 392 176 48 9 '#334155' $false 'Center' 'Center'
    Draw-RoundBox $g 1368 485 184 120 8 '#FFFFFF' '#FCA5A5' 1.5
    Draw-Text $g 'wms-generate-\nreplenishment' 1372 492 176 38 10 '#991B1B' $true 'Center' 'Center'
    Draw-Text $g '每日定时 0 0 2 * * ?\n+ 手工触发同源幂等' 1372 536 176 58 9 '#334155' $false 'Center' 'Center'

    # 关键数据流箭头（全部使用无交叉正交或清晰路径，绝不遮挡节点文字）
    Draw-Arrow $g 279 180 358 168 '#2563EB' 2.0 $false $true
    Draw-Arrow $g 279 218 358 310 '#059669' 2.0 $false $true
    Draw-Arrow $g 279 448 358 482 '#16A34A' 2.0 $false $true
    Draw-Arrow $g 279 712 483 680 '#7C3AED' 2.0 $false $true
    Draw-Arrow $g 580 166 633 166 '#2563EB' 1.8 $false $false
    Draw-Arrow $g 580 321 633 321 '#059669' 1.8 $false $true
    Draw-Arrow $g 865 166 973 166 '#475569' 1.8 $false $true
    Draw-Arrow $g 865 490 973 345 '#D97706' 1.8 $false $true
    Draw-Arrow $g 765 655 973 605 '#7C3AED' 1.8 $false $true

    # 正交避让路径：运营人员 <-> P6，P3 -> D2，P5 -> D3
    $capStd = New-Object System.Drawing.Drawing2D.AdjustableArrowCap(5, 6, $true)
    $opPen = New-Object System.Drawing.Pen((C '#D97706'), 2.0)
    $opPen.CustomEndCap = $capStd; $opPen.CustomStartCap = $capStd
    [System.Drawing.PointF[]]$opPts = @(
        (New-Object System.Drawing.PointF -ArgumentList 279, 675),
        (New-Object System.Drawing.PointF -ArgumentList 322, 675),
        (New-Object System.Drawing.PointF -ArgumentList 322, 588),
        (New-Object System.Drawing.PointF -ArgumentList 750, 588),
        (New-Object System.Drawing.PointF -ArgumentList 750, 544)
    )
    $g.DrawLines($opPen, $opPts)
    $opPen.Dispose()

    $dbPen = New-Object System.Drawing.Pen((C '#475569'), 1.9)
    $dbPen.CustomEndCap = $capStd
    [System.Drawing.PointF[]]$p3d2 = @(
        (New-Object System.Drawing.PointF -ArgumentList 470, 372),
        (New-Object System.Drawing.PointF -ArgumentList 470, 404),
        (New-Object System.Drawing.PointF -ArgumentList 915, 404),
        (New-Object System.Drawing.PointF -ArgumentList 915, 318),
        (New-Object System.Drawing.PointF -ArgumentList 973, 318)
    )
    $g.DrawLines($dbPen, $p3d2)
    [System.Drawing.PointF[]]$p5d3 = @(
        (New-Object System.Drawing.PointF -ArgumentList 470, 542),
        (New-Object System.Drawing.PointF -ArgumentList 470, 566),
        (New-Object System.Drawing.PointF -ArgumentList 915, 566),
        (New-Object System.Drawing.PointF -ArgumentList 915, 464),
        (New-Object System.Drawing.PointF -ArgumentList 973, 464)
    )
    $g.DrawLines($dbPen, $p5d3)
    $dbPen.Dispose(); $capStd.Dispose()
    # 到华为云的双向箭头（绕过数据存储区上下边）
    $cloudPen = New-Object System.Drawing.Pen((C '#DC2626'), 2.2)
    $cap = New-Object System.Drawing.Drawing2D.AdjustableArrowCap(5, 6, $true)
    $cloudPen.CustomEndCap = $cap; $cloudPen.CustomStartCap = $cap
    [System.Drawing.PointF[]]$p1 = @(
        (New-Object System.Drawing.PointF -ArgumentList 865, 295),
        (New-Object System.Drawing.PointF -ArgumentList 925, 295),
        (New-Object System.Drawing.PointF -ArgumentList 925, 108),
        (New-Object System.Drawing.PointF -ArgumentList 1460, 108),
        (New-Object System.Drawing.PointF -ArgumentList 1460, 253)
    )
    $g.DrawLines($cloudPen, $p1)
    [System.Drawing.PointF[]]$p2 = @(
        (New-Object System.Drawing.PointF -ArgumentList 765, 700),
        (New-Object System.Drawing.PointF -ArgumentList 1460, 700),
        (New-Object System.Drawing.PointF -ArgumentList 1460, 637)
    )
    $g.DrawLines($cloudPen, $p2)
    $cloudPen.Dispose(); $cap.Dispose()

    Draw-Text $g 'HTTPS SDK-HMAC-SHA256 申报价值 ↔ 关税/增值税（5s超时50201）' 975 88 470 22 9.5 '#B91C1C' $true 'Center' 'Center'
    Draw-Text $g 'HTTPS SDK-HMAC-SHA256 库存快照 ↔ 分仓补货建议（CN/US独立）' 845 706 580 24 9.5 '#B91C1C' $true 'Center' 'Center'

    # 底部平衡说明栏
    Draw-RoundBox $g 34 765 ($w - 68) 64 8 '#F1F5F9' '#CBD5E1' 1.2
    Draw-Text $g 'DFD 平衡核查：顶层 4 类外部实体（卖家、仓库、运营、华为云 FunctionGraph）的所有输入流与输出流均在 P1–P7 中闭合，无无源输出与黑洞加工。' 50 777 ($w - 100) 40 10.5 '#1E293B' $true 'Near' 'Center'

    $cv.Bmp.Save((Join-Path $outDir 'fig-srs-dfd.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $cv.Bmp.Dispose()
}

# ==============================================================================
# 3. fig-arch-overview.png — 系统总体架构图 (1600 x 860)
# ==============================================================================
function Render-Arch {
    $w = 1600; $h = 860
    $cv = New-Canvas $w $h; $g = $cv.G
    Draw-Header $g $w '跨境电商智能仓储与物流系统 — 混合云分层总体架构图' '前后端分离 Web 架构 + 服务端四层解耦（MOD-01 ~ MOD-08）+ 华为云 FunctionGraph 无服务器双函数（0元免费直调）'

    # 左侧主架构区 4 层 (x=32, w=1120)
    $layers = @(
        @{ y=118; h=132; label='展示层\nVue 3 + Vite\nElement Plus'; bg='#EFF6FF'; bd='#2563EB'; tc='#1E3A8A' },
        @{ y=276; h=116; label='接入安全层\nExpress 4\nMOD-01'; bg='#FEF2F2'; bd='#DC2626'; tc='#991B1B' },
        @{ y=418; h=222; label='核心业务层\nMOD-02~08\nServices'; bg='#ECFDF5'; bd='#059669'; tc='#065F46' },
        @{ y=666; h=144; label='数据持久层\nnode:sqlite\nSQLite 3'; bg='#F5F3FF'; bd='#7C3AED'; tc='#5B21B6' }
    )
    foreach ($ly in $layers) {
        Draw-RoundBox $g 32 $ly.y 1126 $ly.h 10 $ly.bg $ly.bd 2
        Draw-RoundBox $g 44 ($ly.y + 12) 150 ($ly.h - 24) 8 '#FFFFFF' $ly.bd 1.4
        Draw-Text $g $ly.label 48 ($ly.y + 16) 142 ($ly.h - 32) 10.5 $ly.tc $true 'Center' 'Center'
    }

    # Layer 1 组件
    $uiCards = @('LoginView\n真实JWT登录\n角色红线说明','SellerWorkspace\n双仓看板/下单预览\n运费税费分列+导出','WarehouseWorkspace\n8步唯一推进按钮\n锁申报价值/清关异常','OperatorWorkspace\n24h风控处置队列\n无取消按钮+检索','ReplenishmentView\nCN/US分仓对比\n仅运营可触发幂等')
    for ($i = 0; $i -lt 5; $i++) {
        $cx = 212 + $i * 186
        Draw-RoundBox $g $cx 134 174 100 8 '#FFFFFF' '#93C5FD' 1.5
        Draw-Text $g $uiCards[$i] ($cx + 6) 140 162 88 9.2 '#0F172A' $true 'Center' 'Center'
    }

    # Layer 2 组件
    $secCards = @('HTTP 安全响应头\nnosniff / DENY\n隐藏 X-Powered-By','requestId 全链路\n异常脱敏中间件\n40001~50201','JWT + bcrypt\n12h 令牌鉴权\n三角色白名单','防越权硬拦截\n禁改税率/库存/申报价\n禁取消订单 40301')
    for ($i = 0; $i -lt 4; $i++) {
        $cx = 212 + $i * 233
        Draw-RoundBox $g $cx 292 220 84 8 '#FFFFFF' '#FCA5A5' 1.5
        Draw-Text $g $secCards[$i] ($cx + 6) 298 208 72 9.2 '#7F1D1D' $true 'Center' 'Center'
    }

    # Layer 3 组件（2行×3列）
    $svcCards = @(
        @{ r=0; c=0; t='MOD-02 库存与初始化'; d='双仓只读总览 · 5SKU演示种子\n开发态仅运营可重置(seed-reset)' },
        @{ r=0; c=1; t='MOD-03 智能分仓与下单'; d='US优先 / CN兜底 / 两仓不足40901\nBEGIN IMMEDIATE 短事务扣库存' },
        @{ r=0; c=2; t='MOD-04 运费与云端税费适配'; d='计费重×20元 · cloudAdapter双模式\nhuaweiSigner SDK-HMAC-SHA256' },
        @{ r=1; c=0; t='MOD-05 8步物流状态机'; d='严格 nextIdx=curIdx+1 防跳步\n终态锁称重/异常 · 锁申报价值' },
        @{ r=1; c=1; t='MOD-06 24h风险地址风控'; d='大小写不敏感 3 不同买家标风险\n订单留存不取消 · 仅确认/补说明' },
        @{ r=1; c=2; t='MOD-07/08 幂等补货与安全导出'; d='CN/US分仓不合并 · 同日幂等去重\nUTF-8 BOM + 防CSV公式注入' }
    )
    foreach ($sc in $svcCards) {
        $cx = 212 + $sc.c * 310
        $cy = 434 + $sc.r * 98
        Draw-RoundBox $g $cx $cy 296 86 8 '#FFFFFF' '#6EE7B7' 1.6
        Draw-Text $g $sc.t ($cx + 10) ($cy + 8) 276 26 10 '#065F46' $true 'Near' 'Center'
        Draw-Text $g $sc.d ($cx + 10) ($cy + 36) 276 44 8.8 '#334155' $false 'Near' 'Center'
    }

    # Layer 4 数据库表卡片
    $tables = @('users\n三角色哈希','warehouses\n仅 CN / US','products\n整数分申报价','inventory\nCHECK(qty>=0)','orders\n分列费用+风控','logistics_logs\n全链路审计','replenishment\n三列UNIQUE幂等')
    for ($i = 0; $i -lt 7; $i++) {
        $cx = 212 + $i * 133
        Draw-RoundBox $g $cx 686 123 104 8 '#FFFFFF' '#C4B5FD' 1.5
        Draw-Text $g $tables[$i] ($cx + 4) 692 115 92 9.0 '#4C1D95' $true 'Center' 'Center'
    }

    # 层间向下箭头
    Draw-Arrow $g 650 250 650 274 '#334155' 2.2 $false $true
    Draw-Arrow $g 650 392 650 416 '#334155' 2.2 $false $true
    Draw-Arrow $g 650 640 650 664 '#334155' 2.2 $false $true

    # 右侧：华为云 FunctionGraph 专属云端柱
    Draw-RoundBox $g 1218 118 350 692 12 '#FFF7ED' '#EA580C' 2.2
    Draw-Text $g '华为云 FunctionGraph 云端' 1230 136 326 30 13 '#9A3412' $true 'Center' 'Center'
    Draw-Text $g '华北-北京四 (cn-north-4) · 128MB 免费档' 1230 168 326 24 9.5 '#C2410C' $false 'Center' 'Center'

    Draw-RoundBox $g 1242 214 302 108 10 '#FFFFFF' '#FDBA74' 1.6
    Draw-Text $g '安全接入网关策略（0元零APIG）' 1252 224 282 26 10.5 '#9A3412' $true 'Center' 'Center'
    Draw-Text $g '官方 InvokeFunction 同步 API\nSDK-HMAC-SHA256 签名直调\n本地 .env 隔离 AK/SK 绝不入库' 1252 252 282 62 9.0 '#334155' $false 'Center' 'Center'

    Draw-RoundBox $g 1242 356 302 182 10 '#FFFFFF' '#F97316' 1.8
    Draw-Text $g '云函数 #1：wms-calc-tax' 1252 368 282 28 11 '#9A3412' $true 'Center' 'Center'
    Draw-Text $g '运行时：Node.js 18.15（零外部依赖）\n关税 = 申报价值 × 10%\n增值税 = (申报价值 + 关税) × 5%\n实测：100 → 10.00 / 5.50 / 15.50\n云端耗时：4.48ms · 超时5s抛50201' 1252 400 282 128 9.2 '#1E293B' $false 'Center' 'Center'

    Draw-RoundBox $g 1242 572 302 210 10 '#FFFFFF' '#F97316' 1.8
    Draw-Text $g '云函数 #2：wms-generate-replenishment' 1252 584 282 28 10.2 '#9A3412' $true 'Center' 'Center'
    Draw-Text $g '定时触发器：daily-replenishment-timer\nCron：0 0 2 * * ?（已启用）\n手工触发：仅运营可调同一函数\n分仓计算：US=15 / CN=0 绝不合并\n实测耗时：11.04ms · 同日幂等去重' 1252 618 282 150 9.2 '#1E293B' $false 'Center' 'Center'

    # 业务层连接华为云双箭头
    Draw-Arrow $g 1130 475 1240 446 '#EA580C' 2.4 $false $true
    Draw-Arrow $g 1130 578 1240 660 '#EA580C' 2.4 $false $true
    Draw-Text $g 'HTTPS' 1152 436 60 22 9 '#C2410C' $true 'Center' 'Center'
    Draw-Text $g 'HTTPS' 1152 595 60 22 9 '#C2410C' $true 'Center' 'Center'

    $cv.Bmp.Save((Join-Path $outDir 'fig-arch-overview.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $cv.Bmp.Dispose()
}

# ==============================================================================
# 4. fig-db-er.png — SQLite 7 张核心表 E-R 图 (1600 x 880)
# ==============================================================================
function Draw-EntityCard($g, [float]$x, [float]$y, [float]$w, [float]$h, [string]$title, [string]$hdrHex, [string[]]$fields) {
    Draw-RoundBox $g $x $y $w $h 8 '#FFFFFF' $hdrHex 2
    $path = New-RoundRectPath $x $y $w 36 8
    $hb = New-Object System.Drawing.SolidBrush((C $hdrHex))
    $g.FillPath($hb, $path)
    $g.FillRectangle($hb, $x, $y + 20, $w, 16)
    $hb.Dispose(); $path.Dispose()
    Draw-Text $g $title ($x + 8) $y ($w - 16) 36 11 '#FFFFFF' $true 'Center' 'Center'
    $fy = $y + 42
    foreach ($f in $fields) {
        $isKey = $f.StartsWith('[PK]') -or $f.StartsWith('[FK]') -or $f.StartsWith('[UK]')
        $col = if ($f.StartsWith('[PK]')) { '#1D4ED8' } elseif ($f.StartsWith('[UK]')) { '#B45309' } elseif ($f.StartsWith('[FK]')) { '#0F766E' } else { '#334155' }
        Draw-Text $g $f ($x + 12) $fy ($w - 20) 22 9.2 $col $isKey 'Near' 'Center' 'Consolas'
        $fy += 23
    }
}

function Render-ER {
    $w = 1600; $h = 880
    $cv = New-Canvas $w $h; $g = $cv.G
    Draw-Header $g $w '跨境电商智能仓储与物流系统 — 数据库 7 张核心表 E-R 关系图' 'SQLite 3（node:sqlite WAL 模式）· 严格外键、CHECK 非负库存约束与两处联合 UNIQUE 物理防重约束'

    # Top row
    Draw-EntityCard $g 40 125 320 185 'users（用户与角色表）' '#1E3A8A' @(
        '[PK] id INTEGER',
        '[UK] username TEXT UNIQUE',
        '     display_name TEXT',
        '     password_hash TEXT (bcrypt)',
        '     role IN (SELLER/WAREHOUSE/OPERATOR)'
    )

    Draw-EntityCard $g 595 125 385 215 'products（商品基础信息表）' '#0F766E' @(
        '[PK] id INTEGER',
        '[UK] sku TEXT UNIQUE',
        '     name TEXT',
        '     declared_value_cents INT (>0)',
        '     default_weight_kg / L / W / H',
        '     safety_stock INTEGER (>=0)'
    )

    Draw-EntityCard $g 1190 125 365 162 'warehouses（仓库字典表）' '#1D4ED8' @(
        '[PK] code TEXT CHECK(CN/US)',
        '     name TEXT',
        '     country TEXT',
        '     -- 仅存在 CN 与 US 两仓'
    )

    # Middle-left: orders
    Draw-EntityCard $g 40 405 460 410 'orders（发货单主表 · 运费与税费严格分列）' '#059669' @(
        '[PK] id INTEGER',
        '[UK] order_no TEXT UNIQUE',
        '[FK] seller_id -> users(id)',
        '[FK] product_id -> products(id)',
        '[FK] warehouse_code -> warehouses(code)',
        '     buyer_account / shipping_address',
        '     normalized_address [IDX + created_at]',
        '     quantity / declared_value (两位小数)',
        '     actual_w / vol_w / charge_w / shipping_fee',
        '     tariff_fee / vat_fee / tax_total / tax_source',
        '     logistics_status (8步枚举) / customs_abnormal',
        '     is_risk (0/1) / risk_handle_status (无CANCEL)'
    )

    # Middle-center: logistics_logs
    Draw-EntityCard $g 595 570 390 245 'logistics_logs（全链路审计日志表）' '#475569' @(
        '[PK] id INTEGER',
        '[FK] order_id -> orders(id) CASCADE',
        '[FK] operator_id -> users(id)',
        '     from_status / to_status',
        '     action_type (CREATE/WEIGH/ADVANCE/',
        '                  MARK_ABNORMAL/RISK_HANDLE)',
        '     note TEXT / created_at'
    )

    # Middle-right: inventory
    Draw-EntityCard $g 1110 355 445 190 'inventory（双仓库存表 · 防负库存）' '#7C3AED' @(
        '[PK] id INTEGER',
        '[FK] product_id -> products(id)',
        '[FK] warehouse_code -> warehouses(code)',
        '     quantity INTEGER CHECK(quantity >= 0)',
        '[UK] UNIQUE(product_id, warehouse_code)'
    )

    # Bottom-right: replenishment_suggestions
    Draw-EntityCard $g 1085 600 470 225 'replenishment_suggestions（分仓幂等补货表）' '#D97706' @(
        '[PK] id INTEGER',
        '[FK] product_id -> products(id)',
        '[FK] warehouse_code -> warehouses(code)',
        '     suggest_date TEXT (YYYY-MM-DD)',
        '     current_stock / safety_stock / suggested_qty',
        '     trigger_type (CRON / MANUAL) / source',
        '[UK] UNIQUE(product_id, warehouse_code, suggest_date)'
    )

    # 关系连线与基数标注
    Draw-Arrow $g 160 310 160 403 '#1E3A8A' 2.0 $false $false
    Draw-Text $g '1 : N（创建发货单）' 168 345 145 24 9.2 '#1E3A8A' $true 'Near' 'Center'

    Draw-Arrow $g 595 260 420 403 '#0F766E' 2.0 $false $false
    Draw-Text $g '1 : N' 475 305 52 22 9.2 '#0F766E' $true 'Center' 'Center'

    Draw-Arrow $g 980 230 1108 400 '#7C3AED' 2.0 $false $false
    Draw-Text $g '1 : N' 1020 292 50 22 9.2 '#7C3AED' $true 'Center' 'Center'

    Draw-Arrow $g 1370 287 1370 353 '#1D4ED8' 2.0 $false $false
    Draw-Text $g '1 : N' 1380 308 50 22 9.2 '#1D4ED8' $true 'Near' 'Center'

    Draw-Arrow $g 500 680 593 680 '#475569' 2.0 $false $false
    Draw-Text $g '1 : N' 522 654 50 22 9.2 '#475569' $true 'Center' 'Center'

    Draw-Arrow $g 360 215 680 568 '#475569' 1.6 $true $false
    Draw-Text $g '操作人 1:N' 495 395 88 22 9 '#475569' $false 'Center' 'Center'

    Draw-Arrow $g 980 280 1083 655 '#D97706' 1.8 $false $false
    Draw-Text $g '1 : N' 998 465 50 22 9.2 '#B45309' $true 'Center' 'Center'

    $rp = New-Object System.Drawing.Pen((C '#D97706'), 1.8)
    $cap = New-Object System.Drawing.Drawing2D.AdjustableArrowCap(5, 6, $true)
    $rp.CustomEndCap = $cap
    [System.Drawing.PointF[]]$rpPts = @(
        (New-Object System.Drawing.PointF -ArgumentList 1555, 210),
        (New-Object System.Drawing.PointF -ArgumentList 1580, 210),
        (New-Object System.Drawing.PointF -ArgumentList 1580, 710),
        (New-Object System.Drawing.PointF -ArgumentList 1557, 710)
    )
    $g.DrawLines($rp, $rpPts)
    $rp.Dispose(); $cap.Dispose()

    $cv.Bmp.Save((Join-Path $outDir 'fig-db-er.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $cv.Bmp.Dispose()
}

# ==============================================================================
# 5. fig-order-seq.png — 下单分仓、云端算税、事务扣库存与风控时序图 (1600 x 860)
# ==============================================================================
function Render-Sequence {
    $w = 1600; $h = 860
    $cv = New-Canvas $w $h; $g = $cv.G
    Draw-Header $g $w '卖家下单、智能分仓、华为云算税与事务原子扣库存时序图' '核心架构设计：锁外完成华为云 HTTPS 算税（防锁库 + 5s超时50201），锁内 BEGIN IMMEDIATE 原子扣库存与 24h 风控判定'

    $actors = @(
        @{ x=130;  t='卖家浏览器\n(SellerWorkspace)'; c='#1E3A8A' },
        @{ x=420;  t='MOD-01 鉴权\n(JWT + RBAC)'; c='#DC2626' },
        @{ x=740;  t='orderService\n(MOD-03/04/06)'; c='#059669' },
        @{ x=1110; t='cloudAdapter +\n华为云 wms-calc-tax'; c='#EA580C' },
        @{ x=1445; t='SQLite 3\n(WAL 事务库)'; c='#7C3AED' }
    )

    $topBoxY = 118; $lineTop = 186; $lineBot = 815
    $dashPen = New-Object System.Drawing.Pen((C '#94A3B8'), 1.6)
    $dashPen.DashStyle = [System.Drawing.Drawing2D.DashStyle]::Dash
    foreach ($a in $actors) {
        Draw-RoundBox $g ($a.x - 102) $topBoxY 204 64 8 $a.c $a.c 1.8
        Draw-Text $g $a.t ($a.x - 96) ($topBoxY + 6) 192 52 10 '#FFFFFF' $true 'Center' 'Center'
        $g.DrawLine($dashPen, $a.x, $lineTop, $a.x, $lineBot)
    }
    $dashPen.Dispose()

    # 高亮 BEGIN IMMEDIATE 事务区框
    Draw-RoundBox $g 695 480 815 245 10 '#F5F3FF' '#A78BFA' 1.8
    Draw-Text $g 'SQLite BEGIN IMMEDIATE 短事务临界区（原子性：要么扣减目标仓，要么回滚两仓均不变）' 712 486 785 26 9.8 '#5B21B6' $true 'Near' 'Center'

    $msgs = @(
        @{ y=222; x1=130;  x2=420;  c='#1E3A8A'; d=$false; txt='1. POST /api/orders（携带 Bearer JWT + 下单表单）' },
        @{ y=268; x1=420;  x2=740;  c='#DC2626'; d=$false; txt='2. 校验 SELLER 角色 + 禁用字段黑名单（篡改税率/库存/分仓直接 40301）' },
        @{ y=318; x1=740;  x2=1445; c='#059669'; d=$false; txt='3. 核算运费（计费重×20元）+ 锁外预检 CN/US 库存（双仓均不足直接 40901）' },
        @{ y=374; x1=740;  x2=1110; c='#EA580C'; d=$false; txt='4. 锁外调用华为云 wms-calc-tax（SDK-HMAC-SHA256，5s 超时保护）' },
        @{ y=432; x1=1110; x2=740;  c='#EA580C'; d=$true;  txt='5. 返回 { tariff, vat, taxTotal, source:"huawei-fg" }（故障抛 50201 绝不返 0.00）' },
        @{ y=535; x1=740;  x2=1445; c='#7C3AED'; d=$false; txt='6. 事务内复查库存并执行条件扣减：UPDATE inventory SET qty=qty-? WHERE qty>=?' },
        @{ y=585; x1=1445; x2=740;  c='#7C3AED'; d=$true;  txt='7. changes==1 成功；若 changes!=1 则立即 ROLLBACK 抛 40901（两仓库存不变）' },
        @{ y=638; x1=740;  x2=1445; c='#D97706'; d=$false; txt='8. 24h 规范地址 LOWER(TRIM(buyer)) 去重判定（第3位不同买家标 is_risk=1 不取消）' },
        @{ y=690; x1=740;  x2=1445; c='#059669'; d=$false; txt='9. INSERT orders + INSERT logistics_logs → COMMIT 提交事务' },
        @{ y=775; x1=740;  x2=130;  c='#1E3A8A'; d=$true;  txt='10. HTTP 201 返回新订单（运费与云端税费严格分列展示）' }
    )

    foreach ($m in $msgs) {
        Draw-Arrow $g $m.x1 $m.y $m.x2 $m.y $m.c 2.2 $m.d $false
        $lx = [Math]::Min($m.x1, $m.x2) + 12
        $lw = [Math]::Max([Math]::Abs($m.x2 - $m.x1) - 24, 720)
        Draw-Text $g $m.txt $lx ($m.y - 28) $lw 26 9.5 '#0F172A' $true 'Near' 'Center'
    }

    $cv.Bmp.Save((Join-Path $outDir 'fig-order-seq.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $cv.Bmp.Dispose()
}

# ==============================================================================
# 6. fig-state-machine.png — 8 步严禁跳步物流状态机图 (1600 x 720)
# ==============================================================================
function Render-StateMachine {
    $w = 1600; $h = 720
    $cv = New-Canvas $w $h; $g = $cv.G
    Draw-Header $g $w '8 步严格顺序物流状态机与清关异常/终态锁定控制图' '核心规则：nextIdx === curIdx + 1 强制顺序推进；跳步/回退返 40901；仓库禁改申报价值返 40301；已送达终态锁称重与异常'

    # 顶部红色非法跳步警告条
    Draw-RoundBox $g 56 122 ($w - 112) 64 10 '#FEF2F2' '#DC2626' 2
    Draw-Text $g '【禁止跳步 / 逆向回退红线】若 nextIdx != curIdx + 1（例如：待拣货 → 已打包），后端 logisticsService 强制拦截返回 HTTP 409 / code=40901，原状态不变' 74 134 ($w - 148) 40 10.6 '#991B1B' $true 'Center' 'Center'

    # 第一行 4 个状态 (步骤 1 -> 4)
    $row1 = @(
        @{ idx='1'; code='PENDING_PICK'; cn='待拣货'; bg='#EFF6FF'; bd='#2563EB' },
        @{ idx='2'; code='PICKED';       cn='已拣货'; bg='#EFF6FF'; bd='#2563EB' },
        @{ idx='3'; code='PACKED';       cn='已打包'; bg='#ECFDF5'; bd='#059669' },
        @{ idx='4'; code='COLLECTED';    cn='已取件'; bg='#ECFDF5'; bd='#059669' }
    )
    for ($i = 0; $i -lt 4; $i++) {
        $bx = 70 + $i * 380
        $by = 235
        Draw-RoundBox $g $bx $by 290 96 12 $row1[$i].bg $row1[$i].bd 2.2
        Draw-Text $g ("STEP $($row1[$i].idx) · $($row1[$i].cn)") $bx ($by + 16) 290 34 14 '#0F172A' $true 'Center' 'Center'
        Draw-Text $g $row1[$i].code $bx ($by + 54) 290 28 10.5 '#475569' $true 'Center' 'Center' 'Consolas'
        if ($i -lt 3) {
            Draw-Arrow $g ($bx + 292) ($by + 48) ($bx + 378) ($by + 48) '#0F172A' 2.6 $false $false
            Draw-Text $g '+1步' ($bx + 300) ($by + 20) 70 24 9.5 '#1E3A8A' $true 'Center' 'Center'
        }
    }

    # 从 STEP 4 折返到第二行 STEP 5 (右到左蛇形或左到右？左到右更易读！用长折线连接 STEP 4 -> STEP 5)
    $turnPen = New-Object System.Drawing.Pen((C '#0F172A'), 2.6)
    $cap = New-Object System.Drawing.Drawing2D.AdjustableArrowCap(5, 6, $true)
    $turnPen.CustomEndCap = $cap
    [System.Drawing.PointF[]]$turnPts = @(
        (New-Object System.Drawing.PointF -ArgumentList 1355, 333),
        (New-Object System.Drawing.PointF -ArgumentList 1355, 376),
        (New-Object System.Drawing.PointF -ArgumentList 215, 376),
        (New-Object System.Drawing.PointF -ArgumentList 215, 418)
    )
    $g.DrawLines($turnPen, $turnPts)
    $turnPen.Dispose(); $cap.Dispose()
    Draw-Text $g '仅允许单步顺延推进：已取件 → 国内段 (+1步)' 560 352 460 22 9.8 '#1E3A8A' $true 'Center' 'Center'

    # 第二行 4 个状态 (步骤 5 -> 8)
    $row2 = @(
        @{ idx='5'; code='DOMESTIC';  cn='国内段';         bg='#FFFBEB'; bd='#D97706' },
        @{ idx='6'; code='CUSTOMS';   cn='清关';           bg='#FFF7ED'; bd='#EA580C' },
        @{ idx='7'; code='LAST_MILE'; cn='末端';           bg='#F5F3FF'; bd='#7C3AED' },
        @{ idx='8'; code='DELIVERED'; cn='已送达（终态）'; bg='#DCFCE7'; bd='#15803D' }
    )
    for ($i = 0; $i -lt 4; $i++) {
        $bx = 70 + $i * 380
        $by = 420
        Draw-RoundBox $g $bx $by 290 96 12 $row2[$i].bg $row2[$i].bd 2.4
        Draw-Text $g ("STEP $($row2[$i].idx) · $($row2[$i].cn)") $bx ($by + 16) 290 34 13.5 '#0F172A' $true 'Center' 'Center'
        Draw-Text $g $row2[$i].code $bx ($by + 54) 290 28 10.5 '#475569' $true 'Center' 'Center' 'Consolas'
        if ($i -lt 3) {
            Draw-Arrow $g ($bx + 292) ($by + 48) ($bx + 378) ($by + 48) '#0F172A' 2.6 $false $false
            Draw-Text $g '+1步' ($bx + 300) ($by + 20) 70 24 9.5 '#1E3A8A' $true 'Center' 'Center'
        }
    }

    # 底部 3 张状态机约束卡片
    Draw-RoundBox $g 70 558 455 122 10 '#EFF6FF' '#2563EB' 1.8
    Draw-Text $g '【只读锁】仓库称重与申报价值防篡改红线' 86 570 423 28 11 '#1E3A8A' $true 'Near' 'Center'
    Draw-Text $g '• 在途环节允许复核实重与长宽高，自动重算运费\n• 严禁修改 declaredValue / 税费（后端拦截 40301）\n• 每次称重与推进均自动写入 logistics_logs 轨迹表' 86 600 423 70 9.5 '#334155' $false 'Near' 'Center'

    Draw-RoundBox $g 572 558 455 122 10 '#FFF7ED' '#EA580C' 1.8
    Draw-Text $g '【独立标记】清关异常正交标记（不中断状态机）' 588 570 423 28 11 '#9A3412' $true 'Near' 'Center'
    Draw-Text $g '• 独立字段 customs_abnormal (0/1) + 原因说明\n• 可在清关等在途阶段独立标记或解除异常\n• 解除后可继续按顺序从「清关」推进至「末端」' 588 600 423 70 9.5 '#334155' $false 'Near' 'Center'
    Draw-Arrow $g 595 516 740 556 '#EA580C' 2.0 $true $true

    Draw-RoundBox $g 1075 558 455 122 10 '#F0FDF4' '#15803D' 1.8
    Draw-Text $g '【终态锁】已送达（DELIVERED）不可变保护' 1091 570 423 28 11 '#166534' $true 'Near' 'Center'
    Draw-Text $g '• 禁止继续推进状态（后端返回 40901）\n• 禁止重复称重篡改运费（后端返回 40901）\n• 禁止再修改清关异常状态（后端返回 40901）' 1091 600 423 70 9.5 '#334155' $false 'Near' 'Center'
    Draw-Arrow $g 1355 516 1355 556 '#15803D' 2.0 $false $false

    $cv.Bmp.Save((Join-Path $outDir 'fig-state-machine.png'), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $cv.Bmp.Dispose()
}

Render-Gantt
Render-DFD
Render-Arch
Render-ER
Render-Sequence
Render-StateMachine
Write-Host "[DIAGRAMS OK] Rendered 6 PNG diagrams to $outDir"
