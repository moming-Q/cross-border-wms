import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const templateDir = path.resolve(repoRoot, '../实验课模板');
const finalMdDir = path.join(repoRoot, 'docs/final');
const outDir = path.join(repoRoot, 'docs/reports');

fs.mkdirSync(outDir, { recursive: true });

const COVER_META = {
  college: '软件学院',
  grade: '2025级',
  members: '亓晟泽、张博文、王雨柔、宣思羽',
  dateText: '2026 年 12 月 17 日'
};

const REPORT_SPECS = [
  {
    template: '项目开发计划.docx',
    sourceMd: '01-项目开发计划.md',
    outputDocx: '01-项目开发计划-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统——项目开发计划'
  },
  {
    template: '需求规格文档.docx',
    sourceMd: '02-需求规格说明书-SRS.md',
    outputDocx: '02-需求规格说明书-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统——需求规格说明书'
  },
  {
    template: '概要设计文档.docx',
    sourceMd: '03-概要设计说明书.md',
    outputDocx: '03-概要设计说明书-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统——概要设计说明书'
  },
  {
    template: '详细设计文档.docx',
    sourceMd: '04-详细设计说明书.md',
    outputDocx: '04-详细设计说明书-项目22.docx',
    coverTitle: '跨境电商智能仓储与物流系统——详细设计说明书'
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
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();
}

function makeRunXml(text, { bold = false, font = '宋体', sizeHalfPt = 21, color = null } = {}) {
  const lines = String(text ?? '').split('\n');
  const parts = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) parts.push('<w:br/>');
    parts.push(`<w:t xml:space="preserve">${escapeXml(lines[i])}</w:t>`);
  }
  const rPr = [
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="${font}"/>`,
    bold ? '<w:b/>' : '',
    color ? `<w:color w:val="${color}"/>` : '',
    `<w:sz w:val="${sizeHalfPt}"/><w:szCs w:val="${sizeHalfPt}"/>`
  ]
    .filter(Boolean)
    .join('');
  return `<w:r><w:rPr>${rPr}</w:rPr>${parts.join('')}</w:r>`;
}

function makeRichParagraph(rawText, styleId = 'StudentBody_a', { indent = false, font = '宋体', sizeHalfPt = 21 } = {}) {
  const normalized = String(rawText ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

  // 解析 **加粗** 片段
  const tokens = normalized.split(/(\*\*[^*]+\*\*)/g).filter((t) => t.length > 0);
  const runs = tokens
    .map((tok) => {
      if (tok.startsWith('**') && tok.endsWith('**')) {
        return makeRunXml(tok.slice(2, -2), { bold: true, font, sizeHalfPt });
      }
      return makeRunXml(tok, { bold: false, font, sizeHalfPt });
    })
    .join('');

  const pPrParts = [`<w:pStyle w:val="${styleId}"/>`];
  if (indent) {
    pPrParts.push('<w:ind w:firstLineChars="200" w:firstLine="420"/>');
  }
  return `<w:p><w:pPr>${pPrParts.join('')}</w:pPr>${runs}</w:p>`;
}

function makeHeadingParagraph(level, text) {
  const styleId = level === 1 ? 'StudentBody_1' : level === 2 ? 'StudentBody_2' : 'StudentBody_a';
  const clean = cleanInlineMarkdown(text);
  const sizeHalfPt = level === 1 ? 28 : level === 2 ? 24 : 22;
  const font = level <= 2 ? '黑体' : '宋体';
  const pPr = `<w:pStyle w:val="${styleId}"/><w:spacing w:before="${level === 1 ? 240 : 140}" w:after="100"/>`;
  return `<w:p><w:pPr>${pPr}</w:pPr>${makeRunXml(clean, { bold: true, font, sizeHalfPt })}</w:p>`;
}

function makeCodeBlockParagraphs(codeLines) {
  return codeLines
    .map(
      (line) =>
        `<w:p><w:pPr><w:pStyle w:val="StudentBody_SmallText"/><w:shd w:val="clear" w:color="auto" w:fill="F4F6FA"/><w:spacing w:before="20" w:after="20" w:line="260" w:lineRule="auto"/></w:pPr>${makeRunXml(
          line || ' ',
          { font: 'Consolas', sizeHalfPt: 18 }
        )}</w:p>`
    )
    .join('');
}

function makeTableXml(headerCells, bodyRows) {
  const colCount = headerCells.length;
  const totalTwips = 8640; // A4 可用宽度约 15.2cm
  const colWidth = Math.floor(totalTwips / colCount);
  const gridCols = Array.from({ length: colCount }, () => `<w:gridCol w:w="${colWidth}"/>`).join('');

  const tblPr = `
    <w:tblPr>
      <w:tblW w:w="${totalTwips}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="6" w:space="0" w:color="475569"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:bottom w:val="single" w:sz="6" w:space="0" w:color="475569"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      </w:tblBorders>
      <w:tblCellMar>
        <w:top w:w="80" w:type="dxa"/>
        <w:left w:w="100" w:type="dxa"/>
        <w:bottom w:w="80" w:type="dxa"/>
        <w:right w:w="100" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>`;

  const makeRow = (cells, isHeader) => {
    const tcs = cells
      .map((cell) => {
        const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EEF7"/>' : '';
        const txt = cleanInlineMarkdown(cell);
        return `<w:tc><w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/>${shd}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="40" w:after="40" w:line="260" w:lineRule="auto"/></w:pPr>${makeRunXml(
          txt,
          { bold: isHeader, font: isHeader ? '黑体' : '宋体', sizeHalfPt: 18 }
        )}</w:p></w:tc>`;
      })
      .join('');
    return `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${tcs}</w:tr>`;
  };

  const rowsXml = [makeRow(headerCells, true), ...bodyRows.map((r) => makeRow(r, false))].join('');
  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${rowsXml}</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr></w:p>`;
}

function splitMdTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function readPngDimensions(pngBuffer) {
  // PNG IHDR 宽高位于字节 16..23（大端无符号 32 位整数）
  if (pngBuffer.length < 24 || pngBuffer.readUInt32BE(0) !== 0x89504e47) {
    throw new Error('无效的 PNG 图片文件头');
  }
  return {
    width: pngBuffer.readUInt32BE(16),
    height: pngBuffer.readUInt32BE(20)
  };
}

function makeImageParagraphXml(rId, docPrId, name, caption, widthPx, heightPx) {
  // A4 可用内容宽约 14.8cm = 5328000 EMU，保持原图精确长宽比
  const cx = 5328000;
  const cy = Math.round((cx * heightPx) / widthPx);
  const safeName = escapeXml(name);
  const safeDesc = escapeXml(caption || name);

  const imgPara = `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="60"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${safeName}" descr="${safeDesc}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${safeName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

  const capPara = caption
    ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="20" w:after="140"/></w:pPr>${makeRunXml(
        caption,
        { bold: true, font: '宋体', sizeHalfPt: 18, color: '334155' }
      )}</w:p>`
    : '';

  return imgPara + capPara;
}

function markdownToOoxml(mdText, imageCtx) {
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

    // 跳过文档顶部 # 主标题（封面已显示）
    if (trimmed.startsWith('# ')) {
      i += 1;
      continue;
    }

    // 嵌入工程图：![图题](diagrams/fig-xxx.png)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && imageCtx) {
      const caption = cleanInlineMarkdown(imgMatch[1]);
      const relPath = imgMatch[2].trim();
      const absPath = path.resolve(outDir, relPath);
      if (!fs.existsSync(absPath)) {
        throw new Error(`找不到要嵌入报告的图片文件：${absPath}`);
      }
      const pngBuf = fs.readFileSync(absPath);
      const { width, height } = readPngDimensions(pngBuf);
      const mediaFile = path.basename(absPath);
      const imgNum = imageCtx.images.length + 1;
      const rId = `rIdImg${imgNum}`;
      const docPrId = 1000 + imgNum;
      imageCtx.images.push({ rId, mediaFile, pngBuf });
      blocks.push(makeImageParagraphXml(rId, docPrId, mediaFile, caption, width, height));
      i += 1;
      continue;
    }

    // 代码块
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing ```
      blocks.push(makeCodeBlockParagraphs(codeLines));
      continue;
    }

    // 标题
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

    // Markdown 表格
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|/.test(lines[i + 1].trim())) {
      const header = splitMdTableRow(trimmed);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const r = splitMdTableRow(lines[i]);
        while (r.length < header.length) r.push('');
        rows.push(r.slice(0, header.length));
        i += 1;
      }
      blocks.push(makeTableXml(header, rows));
      continue;
    }

    // 列表或普通段落
    if (/^[-*]\s+/.test(trimmed)) {
      blocks.push(makeRichParagraph(`• ${trimmed.replace(/^[-*]\s+/, '')}`, 'StudentBody_a', { indent: false }));
      i += 1;
      continue;
    }

    blocks.push(makeRichParagraph(trimmed, 'StudentBody_a', { indent: true }));
    i += 1;
  }

  // 生成简明目录页（随后分页进入第 1 章正文）
  const tocParagraphs = [
    makeHeadingParagraph(1, '目  录'),
    ...h1List.map((h) => makeRichParagraph(h, 'StudentBody_a', { indent: false })),
    '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
  ].join('');

  return tocParagraphs + blocks.join('');
}

function extractCoverParagraphs(innerBody) {
  // 找到封面节结束标签（首个包含 <w:sectPr> 的 </w:p> 结尾）
  const firstSectPrIdx = innerBody.indexOf('<w:sectPr');
  if (firstSectPrIdx === -1) {
    throw new Error('未在模板中找到封面分节符 <w:sectPr>');
  }
  const coverEndIdx = innerBody.indexOf('</w:p>', firstSectPrIdx);
  if (coverEndIdx === -1) {
    throw new Error('未找到封面分节段落闭合标签 </w:p>');
  }
  return innerBody.slice(0, coverEndIdx + '</w:p>'.length);
}

function patchCoverXml(coverXml, coverTitle) {
  const paraMatches = coverXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
  if (paraMatches.length < 10) {
    throw new Error(`封面段落数量异常（实际 ${paraMatches.length}）`);
  }

  const getParaText = (pXml) =>
    (pXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [])
      .map((m) => m.replace(/<[^>]+>/g, ''))
      .join('');

  const fillPara = (pXml, suffixText) => {
    const runXml = `<w:r><w:rPr><w:rFonts w:ascii="宋体" w:hAnsi="宋体" w:eastAsia="宋体"/><w:u w:val="single"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr><w:t xml:space="preserve"> ${escapeXml(
      suffixText
    )} </w:t></w:r>`;
    return pXml.replace(/<\/w:p>$/, `${runXml}</w:p>`);
  };

  const replaceDatePara = (pXml, dateStr) => {
    const pPrMatch = pXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/);
    const pPr = pPrMatch ? pPrMatch[0] : '<w:pPr><w:jc w:val="center"/></w:pPr>';
    return `<w:p>${pPr}<w:r><w:rPr><w:rFonts w:ascii="宋体" w:hAnsi="宋体" w:eastAsia="宋体"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr><w:t>${escapeXml(
      dateStr
    )}</w:t></w:r></w:p>`;
  };

  const patched = paraMatches.map((pXml) => {
    const t = getParaText(pXml).replace(/\s+/g, '');
    if (t.includes('题目：') || t === '题目') return fillPara(pXml, coverTitle);
    if (t === '学院') return fillPara(pXml, COVER_META.college);
    if (t === '年级') return fillPara(pXml, COVER_META.grade);
    if (t === '组员') return fillPara(pXml, COVER_META.members);
    if (t === '年月日') return replaceDatePara(pXml, COVER_META.dateText);
    return pXml;
  });

  return patched.join('');
}

async function buildSingleDocx(spec) {
  const tplPath = path.join(templateDir, spec.template);
  const mdPath = path.join(finalMdDir, spec.sourceMd);
  const outPath = path.join(outDir, spec.outputDocx);

  const tplBuffer = fs.readFileSync(tplPath);
  const zip = await JSZip.loadAsync(tplBuffer);
  const docXml = await zip.file('word/document.xml').async('string');

  const bodyTag = '<w:body>';
  const bodyStartIdx = docXml.indexOf(bodyTag);
  const bodyCloseIdx = docXml.lastIndexOf('</w:body>');
  const lastSectPrIdx = docXml.lastIndexOf('<w:sectPr', bodyCloseIdx);
  if (bodyStartIdx === -1 || bodyCloseIdx === -1 || lastSectPrIdx === -1) {
    throw new Error(`模板 ${spec.template} 的 word/document.xml 缺少标准 w:body / 尾部 w:sectPr`);
  }

  const prefixXml = docXml.slice(0, bodyStartIdx + bodyTag.length);
  const innerBody = docXml.slice(bodyStartIdx + bodyTag.length, lastSectPrIdx);
  const suffixXml = docXml.slice(lastSectPrIdx);

  const coverRaw = extractCoverParagraphs(innerBody);
  const coverPart = patchCoverXml(coverRaw, spec.coverTitle);

  const mdText = fs.readFileSync(mdPath, 'utf8');
  const imageCtx = { images: [] };
  const bodyOoxml = markdownToOoxml(mdText, imageCtx);

  const newDocXml = `${prefixXml}${coverPart}${bodyOoxml}${suffixXml}`;
  zip.file('word/document.xml', newDocXml);

  if (imageCtx.images.length > 0) {
    let ctXml = await zip.file('[Content_Types].xml').async('string');
    if (!ctXml.includes('Extension="png"')) {
      ctXml = ctXml.replace(
        '</Types>',
        '<Default Extension="png" ContentType="image/png"/></Types>'
      );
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
  const rows = [
    ['项目编号', '项目名称', '班级类型', '角色定位', '成员姓名', '学院', '年级', '负责概要模块', '核心交付与职责说明', '互查搭档'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role A（组长）', '亓晟泽', '软件学院', '2025级', 'MOD-01', '总体架构设计、JWT+RBAC后端防越权、文档统稿、GitHub仓库治理、联调总控', '王雨柔'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role B（后端核心）', '张博文', '软件学院', '2025级', 'MOD-03/04(运费)/05/06', '智能分仓与事务扣库存、运费核算、8步物流状态机+清关异常、24h风险地址判定与运营处置', '宣思羽'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role C（数据与云函数）', '宣思羽', '软件学院', '2025级', 'MOD-02/04(云税费)/07', 'SQLite 7张表与联合唯一约束、种子数据、华为云FunctionGraph双函数（税费+定时/手工幂等补货）', '张博文'],
    ['22', '跨境电商智能仓储与物流系统', '普通班（全做拔尖进阶）', 'Role D（前端与验收）', '王雨柔', '软件学院', '2025级', 'MOD-08', 'Vue 3+Element Plus三角色工作台、费用分列与安全CSV导出、高敏接口权限加固、18组拔尖验收测试集与功能录屏', '亓晟泽']
  ];

  const sheetRowsXml = rows
    .map((r, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = r
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rowNum}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : ' s="2"';
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}" ht="${rIdx === 0 ? 26 : 24}" customHeight="1">${cellsXml}</row>`;
    })
    .join('');

  const colWidths = [11, 28, 22, 18, 12, 12, 10, 22, 54, 12];
  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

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
  <fonts count="2">
    <font><sz val="11"/><name val="微软雅黑"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="微软雅黑"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF7"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${sheetRowsXml}</sheetData>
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
