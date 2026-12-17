import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const templateDir = path.resolve(repoRoot, '../实验课模板');
const finalMdDir = path.join(repoRoot, 'docs/final');
const outDirArgIdx = process.argv.indexOf('--out-dir');
const outDir =
  outDirArgIdx !== -1 && process.argv[outDirArgIdx + 1]
    ? path.resolve(process.argv[outDirArgIdx + 1])
    : path.join(repoRoot, 'docs/reports');
const diagramsBaseDir = path.join(repoRoot, 'docs/reports');

fs.mkdirSync(outDir, { recursive: true });

const COVER_META = {
  college: '软件学院',
  grade: '2025级',
  membersList: ['亓晟泽（组长）', '张博文', '王雨柔', '宣思羽'],
  dateText: '2026 年 12 月 17 日'
};

const REPORT_SPECS = [
  {
    template: '项目开发计划.docx',
    sourceMd: '01-项目开发计划.md',
    outputDocx: '01-项目开发计划-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统（项目开发计划）'
  },
  {
    template: '需求规格文档.docx',
    sourceMd: '02-需求规格说明书-SRS.md',
    outputDocx: '02-需求规格说明书-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统（需求规格说明书）'
  },
  {
    template: '概要设计文档.docx',
    sourceMd: '03-概要设计说明书.md',
    outputDocx: '03-概要设计说明书-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统（概要设计说明书）'
  },
  {
    template: '详细设计文档.docx',
    sourceMd: '04-详细设计说明书.md',
    outputDocx: '04-详细设计说明书-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统（详细设计说明书）'
  }
];

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanInlineMarkdown(text) {
  return String(text ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s（(])\*([^\s*][^*]*?[^\s*]|[^\s*])\*(?=[\s.,;，。；）)]|$)/g, '$1$2')
    .trim();
}

function makeRunXml(text, { bold = false, font = null, sizeHalfPt = null, color = null, italic = false } = {}) {
  const lines = String(text ?? '').split('\n');
  const parts = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) parts.push('<w:br/>');
    parts.push(`<w:t xml:space="preserve">${escapeXml(lines[i])}</w:t>`);
  }
  const rPrParts = [];
  if (font) {
    rPrParts.push(
      `<w:rFonts w:ascii="${font === 'Consolas' ? 'Consolas' : 'Times New Roman'}" w:hAnsi="${
        font === 'Consolas' ? 'Consolas' : 'Times New Roman'
      }" w:eastAsia="${font}"/>`
    );
  }
  if (bold) rPrParts.push('<w:b/>');
  if (italic) rPrParts.push('<w:i/>');
  if (color) rPrParts.push(`<w:color w:val="${color}"/>`);
  if (sizeHalfPt) rPrParts.push(`<w:sz w:val="${sizeHalfPt}"/><w:szCs w:val="${sizeHalfPt}"/>`);

  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
  return `<w:r>${rPr}${parts.join('')}</w:r>`;
}

/**
 * 遵循学校国标模板原生样式：
 * - 正文使用 StudentBody_a（宋体/Times New Roman，11pt，1.2倍行距，段后100）
 * - 一级标题使用 StudentBody_1（黑体 15pt 加粗，大纲级别 0，段后跟下段）
 * - 二级标题使用 StudentBody_2（黑体 12pt 加粗，大纲级别 1，段后跟下段）
 * - 三级标题使用 StudentBody_Heading3（黑体 11pt 加粗，大纲级别 2，段后跟下段）
 */
function makeRichParagraph(rawText, styleId = 'StudentBody_a', { hangingBullet = false } = {}) {
  const normalized = String(rawText ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

  const tokens = normalized.split(/(\*\*[^*]+\*\*)/g).filter((t) => t.length > 0);
  const runs = tokens
    .map((tok) => {
      if (tok.startsWith('**') && tok.endsWith('**')) {
        return makeRunXml(tok.slice(2, -2), { bold: true });
      }
      return makeRunXml(tok, { bold: false });
    })
    .join('');

  const pPrParts = [`<w:pStyle w:val="${styleId}"/>`];
  if (hangingBullet) {
    pPrParts.push('<w:ind w:left="360" w:hanging="240"/>');
  }
  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${runs}</w:p>`;
}

function makeHeadingParagraph(level, text) {
  const styleId =
    level === 1 ? 'StudentBody_1' : level === 2 ? 'StudentBody_2' : 'StudentBody_Heading3';
  const clean = cleanInlineMarkdown(text);
  return `<w:p><w:pPr><w:pStyle w:val="${styleId}"/></w:pPr><w:r><w:t>${escapeXml(clean)}</w:t></w:r></w:p>`;
}

function makeCodeBlockParagraphs(codeLines) {
  const rows = codeLines
    .map(
      (line) =>
        `<w:p><w:pPr><w:pStyle w:val="StudentBody_SmallText"/><w:shd w:val="clear" w:color="auto" w:fill="F5F7FA"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="6" w:color="CBD5E1"/></w:pBdr><w:ind w:left="180" w:right="120"/><w:spacing w:before="20" w:after="20" w:line="250" w:lineRule="auto"/></w:pPr>${makeRunXml(
          line || ' ',
          { font: 'Consolas', sizeHalfPt: 18, color: '1E293B' }
        )}</w:p>`
    )
    .join('');
  return rows + '<w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr></w:p>';
}

function visualTextWeight(text) {
  const clean = cleanInlineMarkdown(text);
  let w = 0;
  for (const ch of clean) {
    w += ch.charCodeAt(0) > 127 ? 1.85 : 1.0;
  }
  return w;
}

/**
 * 严格对齐模板原生表格规范（SAMPLE TABLE 0）：
 * - 竖版正文区总宽 9026 twips（11906 - 1440×2）
 * - 横版附录区总宽 15024 twips（16838 - 907×2）
 * - 固定布局 + 按列内容长度智能分配列宽（避免短列过宽、长列挤成细条）
 * - 模板标准表头灰底 E7E6E6 + 细灰边框 BFBFBF + 跨页重复表头 + 行不跨页截断
 */
function makeTableXml(headerCells, bodyRows, totalTwips = 9026) {
  const colCount = headerCells.length;
  const colWeights = Array.from({ length: colCount }, (_, cIdx) => {
    const hdrW = visualTextWeight(headerCells[cIdx]) * 1.2;
    let bodyMax = 0;
    let bodySum = 0;
    let longestAsciiToken = 0;
    for (const r of bodyRows) {
      const cellClean = cleanInlineMarkdown(r[cIdx] || '');
      const w = visualTextWeight(cellClean);
      if (w > bodyMax) bodyMax = w;
      bodySum += w;
      for (const tok of cellClean.split(/[\s,;/()（）]+/)) {
        if (/^[A-Za-z0-9_.\-:]+$/.test(tok) && tok.length > longestAsciiToken) {
          longestAsciiToken = tok.length;
        }
      }
    }
    const bodyAvg = bodyRows.length > 0 ? bodySum / bodyRows.length : hdrW;
    // 兼顾表头、平均内容、最长英文标识符（避免 WAREHOUSE / warehouses / SRS-OPEN-01 断词）
    const tokenFloor = Math.min(longestAsciiToken * 1.05, 18);
    const raw = Math.max(hdrW, tokenFloor, bodyAvg * 0.7 + bodyMax * 0.3, 8);
    return Math.min(raw, 60);
  });

  const minColTwips = Math.max(Math.floor(totalTwips / (colCount * 2.1)), 760);
  const weightSum = colWeights.reduce((a, b) => a + b, 0);
  const colWidths = colWeights.map((w) =>
    Math.max(minColTwips, Math.floor((totalTwips * w) / weightSum))
  );
  // 归一化总宽精确等于 totalTwips
  const curSum = colWidths.reduce((a, b) => a + b, 0);
  const scale = totalTwips / curSum;
  for (let i = 0; i < colCount; i += 1) {
    colWidths[i] = Math.floor(colWidths[i] * scale);
  }
  colWidths[colCount - 1] += totalTwips - colWidths.reduce((a, b) => a + b, 0);

  const gridCols = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const tblPr = `<w:tblPr><w:tblW w:w="${totalTwips}" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="8C8C8C"/><w:left w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="8C8C8C"/><w:right w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/></w:tblBorders><w:tblCellMar><w:top w:w="75" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="75" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>`;

  const fontHalfPt = colCount >= 7 ? 17 : colCount >= 6 ? 18 : 19;

  const makeRow = (cells, isHeader) => {
    const tcs = cells
      .map((cell, cIdx) => {
        const w = colWidths[cIdx];
        const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/>' : '';
        const txt = cleanInlineMarkdown(cell);
        const isShortCenter = isHeader || (txt.length <= 8 && !txt.includes('\n'));
        const jc = isShortCenter ? '<w:jc w:val="center"/>' : '<w:jc w:val="left"/>';
        // 表头行设 keepNext，确保表头绝不单独孤立在页面最底部
        const keepNextXml = isHeader ? '<w:keepNext/>' : '<w:keepNext w:val="0"/>';
        return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shd}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="StudentBody_TableText"/>${keepNextXml}${jc}</w:pPr>${makeRunXml(
          txt,
          { bold: isHeader, font: '宋体', sizeHalfPt: fontHalfPt }
        )}</w:p></w:tc>`;
      })
      .join('');
    const trPr = isHeader ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>';
    return `<w:tr>${trPr}${tcs}</w:tr>`;
  };

  const rowsXml = [makeRow(headerCells, true), ...bodyRows.map((r) => makeRow(r, false))].join('');
  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="60"/></w:pPr></w:p>`;
}

function splitMdTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let current = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '`') {
      inCode = !inCode;
      current += ch;
    } else if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function readPngDimensions(pngBuffer) {
  if (pngBuffer.length < 24 || pngBuffer.readUInt32BE(0) !== 0x89504e47) {
    throw new Error('无效的 PNG 图片文件头');
  }
  return {
    width: pngBuffer.readUInt32BE(16),
    height: pngBuffer.readUInt32BE(20)
  };
}

function makeImageParagraphXml(rId, docPrId, name, caption, widthPx, heightPx, maxWidthEmu = 5400000) {
  const cx = maxWidthEmu; // 竖版 15.0cm，安全位于 15.92cm 边距内
  const cy = Math.round((cx * heightPx) / widthPx);
  const safeName = escapeXml(name);
  const safeDesc = escapeXml(caption || name);

  // keepNext 保证图片与下方图题永不分页拆开
  const imgPara = `<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/><w:spacing w:before="100" w:after="40"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${safeName}" descr="${safeDesc}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${safeName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

  const capPara = caption
    ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="20" w:after="120"/></w:pPr>${makeRunXml(caption, {
        bold: true,
        font: '宋体',
        sizeHalfPt: 19,
        color: '334155'
      })}</w:p>`
    : '';

  return imgPara + capPara;
}

function parseMarkdownSectionToOoxml(mdText, imageCtx, { tableTotalTwips = 9026, maxImgEmu = 5400000 } = {}) {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  const h1List = [];
  const blocks = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed || trimmed === '---') {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      i += 1;
      continue;
    }

    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && imageCtx) {
      const caption = cleanInlineMarkdown(imgMatch[1]);
      const relPath = imgMatch[2].trim();
      const cand1 = path.resolve(finalMdDir, relPath);
      const cand2 = path.resolve(diagramsBaseDir, relPath);
      const absPath = fs.existsSync(cand1) ? cand1 : cand2;
      if (!fs.existsSync(absPath)) {
        throw new Error(`找不到要嵌入报告的图片文件：${cand1} 或 ${cand2}`);
      }
      const pngBuf = fs.readFileSync(absPath);
      const { width, height } = readPngDimensions(pngBuf);
      const mediaFile = path.basename(absPath);
      const imgNum = imageCtx.images.length + 1;
      const rId = `rIdImg${imgNum}`;
      const docPrId = 1000 + imgNum;
      imageCtx.images.push({ rId, mediaFile, pngBuf });
      blocks.push(makeImageParagraphXml(rId, docPrId, mediaFile, caption, width, height, maxImgEmu));
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(makeCodeBlockParagraphs(codeLines));
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const title = trimmed.slice(3).trim();
      h1List.push(cleanInlineMarkdown(title));
      blocks.push(makeHeadingParagraph(1, title));
      i += 1;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      blocks.push(makeHeadingParagraph(2, trimmed.slice(4).trim()));
      i += 1;
      continue;
    }
    if (trimmed.startsWith('#### ')) {
      blocks.push(makeHeadingParagraph(3, trimmed.slice(5).trim()));
      i += 1;
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|/.test(lines[i + 1].trim())) {
      const header = splitMdTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const r = splitMdTableRow(lines[i]);
        while (r.length < header.length) r.push('');
        rows.push(r.slice(0, header.length));
        i += 1;
      }
      blocks.push(makeTableXml(header, rows, tableTotalTwips));
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      blocks.push(makeRichParagraph(`• ${trimmed.replace(/^[-*]\s+/, '')}`, 'StudentBody_a', { hangingBullet: true }));
      i += 1;
      continue;
    }

    blocks.push(makeRichParagraph(trimmed, 'StudentBody_a'));
    i += 1;
  }

  return { ooxml: blocks.join(''), h1List };
}

/**
 * 构建与官方模板完全一致的标准 Word 自动目录域（带右对齐点状引导线）
 * 后续由 Word/WPS COM 更新域即可写入精确真实页码
 */
function buildStandardTocXml(allH1Titles) {
  const tocTitle = '<w:p><w:pPr><w:pStyle w:val="StudentBody_1"/><w:outlineLvl w:val="9"/></w:pPr><w:r><w:t>目录</w:t></w:r></w:p>';
  const tabPos = 9026; // 竖版正文区满宽

  const tocEntries = allH1Titles
    .map((title, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === allH1Titles.length - 1;
      const beginPart = isFirst
        ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-1" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>'
        : '';
      const endPart = isLast ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : '';
      return `<w:p><w:pPr><w:pStyle w:val="StudentBody_a"/><w:tabs><w:tab w:pos="${tabPos}" w:val="right" w:leader="dot"/></w:tabs><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr>${beginPart}<w:r><w:t>${escapeXml(
        title
      )}</w:t><w:tab/></w:r><w:r><w:t>2</w:t></w:r>${endPart}</w:p>`;
    })
    .join('');

  const pageBreak = '<w:p><w:pPr><w:pStyle w:val="StudentBody_a"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>';
  return tocTitle + tocEntries + pageBreak;
}

/**
 * 精准提取原模板的三段式分节定义：
 * - sect0Para: 封面节（第 1 页，竖版 A4，L/R=1800）
 * - sect1SectPr: 正文节（目录与正文各章，竖版 A4，L/R=1440，页码从 1 开始）
 * - sect2SectPr: 末尾附录节（AI 使用与人工审查记录，横版 A4，L/R=907）
 */
function extractTemplateSections(docXml) {
  const bodyTag = '<w:body>';
  const bodyStartIdx = docXml.indexOf(bodyTag);
  const bodyCloseIdx = docXml.lastIndexOf('</w:body>');
  if (bodyStartIdx === -1 || bodyCloseIdx === -1) {
    throw new Error('模板缺少标准 <w:body>');
  }

  const innerBody = docXml.slice(bodyStartIdx + bodyTag.length, bodyCloseIdx);
  const sectMatches = [...innerBody.matchAll(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g)];
  if (sectMatches.length < 3) {
    throw new Error(`模板分节数量异常（期望 3 节，实际 ${sectMatches.length} 节）`);
  }

  // SECT 0 结束于首个 <w:sectPr> 所在的 </w:p>
  const sect0EndP = innerBody.indexOf('</w:p>', sectMatches[0].index);
  const coverXml = innerBody.slice(0, sect0EndP + '</w:p>'.length);

  // SECT 1 为竖版正文节（第二个 <w:sectPr>）
  const sect1Xml = sectMatches[1][0];
  // SECT 2 为横版附录节（最后一个 <w:sectPr>）
  const sect2Xml = sectMatches[sectMatches.length - 1][0];

  const prefixXml = docXml.slice(0, bodyStartIdx + bodyTag.length);
  const suffixXml = docXml.slice(bodyCloseIdx);

  return { prefixXml, coverXml, sect1Xml, sect2Xml, suffixXml };
}

/**
 * 像素级还原并精准填充学校封面页（严格保证全部内容居中对齐、1 页封板绝不溢出到第 2 页）：
 * - 保留原模板前 5 段（软 件 工 程 导 论 + 实/验/报/告）及末尾封面分节符 <w:sectPr>
 * - 「题目：」单行居中（等线 16pt 加粗，绝不拆行）
 * - 「学院 / 年级 / 4位组员」使用无边框居中双列表格，右列统一底边框下划线，6条横线像素级齐平
 * - 日期「2026 年 12 月 17 日」居中置于第 1 页底部
 */
function buildStandardCoverXml(coverRawXml, coverTitle) {
  // 正确切分自闭合 <w:p .../> 与常规 <w:p>...</w:p>
  const paras = coverRawXml.match(/<w:p\b[^>]*\/>|<w:p\b[\s\S]*?<\/w:p>/g) || [];
  if (paras.length < 6) {
    throw new Error(`封面段落数异常（实际 ${paras.length}）`);
  }

  // 保留原模板顶部标题 5 段：「软 件 工 程 导 论」+ 竖排「实」「验」「报」「告」
  const header5 = paras.slice(0, 5).join('');
  // 保留原模板封面分节符段落（最后一段，含 SECT 0 的 <w:sectPr>），并强制开启 titlePg 避免需求规格模板封面顶部出现页眉
  const lastPara = paras[paras.length - 1];
  const sect0Match = lastPara.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/);
  if (!sect0Match) {
    throw new Error('封面末尾段落未找到 <w:sectPr>');
  }
  let sect0Clean = sect0Match[0];
  if (!sect0Clean.includes('<w:titlePg')) {
    sect0Clean = sect0Clean.replace('</w:sectPr>', '<w:titlePg/></w:sectPr>');
  }
  const sect0BreakPara = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>${sect0Clean}</w:pPr></w:p>`;

  const coverFontPr = (sz = 32) =>
    `<w:rPr><w:rFonts w:ascii="等线" w:eastAsia="等线" w:hAnsi="等线" w:cs="等线"/><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`;

  // 题目行（单行居中，15pt=30，紧凑段距确保整页封面含日期严格落在第 1 页）
  const titlePara = `<w:p><w:pPr><w:spacing w:before="140" w:after="200" w:line="320" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r>${coverFontPr(
    30
  )}<w:t>题目：${escapeXml(coverTitle)}</w:t></w:r></w:p>`;

  // 学院 / 年级 / 组员（4 行）无边框对齐表，右列精确底边框做下划线
  const infoRows = [
    ['学 院', COVER_META.college],
    ['年 级', COVER_META.grade],
    ['组 员', COVER_META.membersList[0]],
    ['', COVER_META.membersList[1]],
    ['', COVER_META.membersList[2]],
    ['', COVER_META.membersList[3]]
  ];

  const noneBorders =
    '<w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>';
  const cellNoneBorders =
    '<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders>';
  const cellUnderlineBorders =
    '<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:right w:val="none"/></w:tcBorders>';

  const rowsXml = infoRows
    .map(([label, val]) => {
      const labelCell = `<w:tc><w:tcPr><w:tcW w:w="1350" w:type="dxa"/>${cellNoneBorders}<w:vAlign w:val="bottom"/></w:tcPr><w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="40" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr><w:r>${coverFontPr(
        30
      )}<w:t xml:space="preserve">${escapeXml(label)}  </w:t></w:r></w:p></w:tc>`;
      const valCell = `<w:tc><w:tcPr><w:tcW w:w="3650" w:type="dxa"/>${cellUnderlineBorders}<w:vAlign w:val="bottom"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr><w:r>${coverFontPr(
        30
      )}<w:t>${escapeXml(val)}</w:t></w:r></w:p></w:tc>`;
      return `<w:tr><w:trPr><w:trHeight w:val="390" w:hRule="atLeast"/></w:trPr>${labelCell}${valCell}</w:tr>`;
    })
    .join('');

  const infoTable = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblBorders>${noneBorders}</w:tblBorders><w:tblCellMar><w:top w:w="10" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:bottom w:w="10" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="1350"/><w:gridCol w:w="3650"/></w:tblGrid>${rowsXml}</w:tbl>`;

  // 日期行（居中置于第 1 页封面底部，与官方模板视觉位置完全一致且绝不溢页）
  const datePara = `<w:p><w:pPr><w:spacing w:before="280" w:after="0" w:line="280" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r>${coverFontPr(
    30
  )}<w:t>${escapeXml(COVER_META.dateText)}</w:t></w:r></w:p>`;

  return header5 + titlePara + infoTable + datePara + sect0BreakPara;
}

async function buildSingleDocx(spec) {
  const tplPath = path.join(templateDir, spec.template);
  const mdPath = path.join(finalMdDir, spec.sourceMd);
  const outPath = path.join(outDir, spec.outputDocx);

  const tplBuffer = fs.readFileSync(tplPath);
  const zip = await JSZip.loadAsync(tplBuffer);
  const docXml = await zip.file('word/document.xml').async('string');

  const { prefixXml, coverXml, sect1Xml, sect2Xml, suffixXml } = extractTemplateSections(docXml);
  const coverPart = buildStandardCoverXml(coverXml, spec.coverTitle);

  const mdFull = fs.readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n');
  const appendixMarker = '\n## 附录 AI 使用与人工审查记录';
  const appIdx = mdFull.indexOf(appendixMarker);
  const mainMd = appIdx !== -1 ? mdFull.slice(0, appIdx) : mdFull;
  const appendixMd = appIdx !== -1 ? mdFull.slice(appIdx + 1) : '';

  const imageCtx = { images: [] };
  // SECT 1: 竖版正文区（宽度 9026 twips）
  const mainParsed = parseMarkdownSectionToOoxml(mainMd, imageCtx, {
    tableTotalTwips: 9026,
    maxImgEmu: 5400000
  });
  // SECT 2: 横版附录区（宽度 15024 twips）
  const appParsed = appendixMd
    ? parseMarkdownSectionToOoxml(appendixMd, imageCtx, {
        tableTotalTwips: 15024,
        maxImgEmu: 8600000
      })
    : { ooxml: '', h1List: [] };

  const allH1Titles = [...mainParsed.h1List, ...appParsed.h1List];
  const tocPart = buildStandardTocXml(allH1Titles);

  // SECT 1 结束段落（携带竖版正文分节属性，之后自然切入 SECT 2 横版附录页）
  const sect1BreakPara = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${sect1Xml}</w:pPr></w:p>`;

  const newDocXml = `${prefixXml}${coverPart}${tocPart}${mainParsed.ooxml}${sect1BreakPara}${appParsed.ooxml}${sect2Xml}${suffixXml}`;
  zip.file('word/document.xml', newDocXml);

  // 提示 Word / WPS 打开时自动更新域（同时后处理脚本也会用 COM 预刷新真实页码）
  const settingsFile = zip.file('word/settings.xml');
  if (settingsFile) {
    let settingsXml = await settingsFile.async('string');
    if (!settingsXml.includes('<w:updateFields')) {
      settingsXml = settingsXml.replace('</w:settings>', '<w:updateFields w:val="true"/></w:settings>');
      zip.file('word/settings.xml', settingsXml);
    }
  }

  if (imageCtx.images.length > 0) {
    let ctXml = await zip.file('[Content_Types].xml').async('string');
    if (!ctXml.includes('Extension="png"')) {
      ctXml = ctXml.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
      zip.file('[Content_Types].xml', ctXml);
    }

    let relsXml = await zip.file('word/_rels/document.xml.rels').async('string');
    const relEntries = imageCtx.images
      .map(
        (img) =>
          `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.mediaFile}"/>`
      )
      .join('');
    relsXml = relsXml.replace('</Relationships>', `${relEntries}</Relationships>`);
    zip.file('word/_rels/document.xml.rels', relsXml);

    for (const img of imageCtx.images) {
      zip.file(`word/media/${img.mediaFile}`, img.pngBuf);
    }
  }

  const outBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.writeFileSync(outPath, outBuf);
  console.log(`[DOCX OK] ${spec.outputDocx} (${outBuf.length} bytes, ${imageCtx.images.length} embedded images)`);
}

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

async function buildTeamXlsx() {
  const titleText = '西北工业大学软件学院《软件工程导论》实验组队信息表（项目 22）';
  const rows = [
    ['项目编号', '项目名称', '班级与标准', '角色定位', '成员姓名', '学院', '年级', '负责概要模块', '核心交付与职责说明', '互查搭档'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role A（组长）', '亓晟泽', '软件学院', '2025级', 'MOD-01', '总体架构设计、JWT+RBAC后端防越权与安全响应头、文档统稿、GitHub仓库治理、联调总控', '王雨柔'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role B（后端核心）', '张博文', '软件学院', '2025级', 'MOD-03/04(运费)/05/06', '智能分仓与事务扣库存、运费核算、8步物流状态机+清关异常+终态锁、24h风险地址判定与运营处置', '宣思羽'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role C（数据与云函数）', '宣思羽', '软件学院', '2025级', 'MOD-02/04(云税费)/07', 'SQLite 7张表与联合唯一约束、种子数据、华为云FunctionGraph双函数（cn-north-4 0元免费直调与定时触发器）', '张博文'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role D（前端与验收）', '王雨柔', '软件学院', '2025级', 'MOD-08', 'Vue 3+Element Plus三角色工作台、费用分列与安全CSV导出、高敏接口权限加固（d19d017）、18组验收测试集与演示录屏', '亓晟泽']
  ];

  // 第 1 行合并标题行
  const titleRowXml = `<row r="1" ht="34" customHeight="1"><c r="A1" t="inlineStr" s="3"><is><t>${escapeXml(
    titleText
  )}</t></is></c>${Array.from({ length: 9 }, (_, i) => `<c r="${colLetter(i + 1)}1" s="3"/>`).join('')}</row>`;

  const dataRowsXml = rows
    .map((r, rIdx) => {
      const rowNum = rIdx + 2;
      const isHeader = rIdx === 0;
      const cellsXml = r
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          const styleIdx = isHeader ? 1 : cIdx === 8 ? 4 : 2;
          return `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t>${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}" ht="${isHeader ? 28 : 48}" customHeight="1">${cellsXml}</row>`;
    })
    .join('');

  const colWidths = [10, 26, 22, 23, 11, 11, 9, 23, 52, 11];
  const colsXml = colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="组队信息表-项目22" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="10.5"/><name val="微软雅黑"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF0F172A"/><name val="微软雅黑"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="微软雅黑"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE7E6E6"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFBFBFBF"/></left>
      <right style="thin"><color rgb="FFBFBFBF"/></right>
      <top style="thin"><color rgb="FFBFBFBF"/></top>
      <bottom style="thin"><color rgb="FFBFBFBF"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <cols>${colsXml}</cols>
  <sheetData>${titleRowXml}${dataRowsXml}</sheetData>
  <mergeCells count="1"><mergeCell ref="A1:J1"/></mergeCells>
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>
</worksheet>`
  );

  const outPath = path.join(outDir, '组队信息表-项目22.xlsx');
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.writeFileSync(outPath, buf);
  console.log(`[XLSX OK] 组队信息表-项目22.xlsx (${buf.length} bytes)`);
}

async function main() {
  for (const spec of REPORT_SPECS) {
    await buildSingleDocx(spec);
  }
  await buildTeamXlsx();
}

main().catch((err) => {
  console.error('[BUILD REPORTS ERROR]', err);
  process.exit(1);
});
