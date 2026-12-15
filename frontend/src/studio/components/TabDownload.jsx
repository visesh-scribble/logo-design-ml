import { Check, BookOpen, Smartphone, ShoppingBag, PenTool, Printer, Tv, FileSpreadsheet, FileText, Download, QrCode } from "lucide-react";
import { useStudio } from "../store.js";
import { STEP_DEFS } from "../steps.js";
import { selectedLogoInfo, interpretStyleWords } from "../../shared/brand.js";
import { downloadSVG, downloadSVGasPNG, downloadSVGasJPG, downloadSVGasPDF, fileBase, downloadBriefPNG, svgToJpegDataUrl, qrDataUrl, qrCardCanvas, canvasToJpegDataUrl } from "../../shared/files.js";
import { WhatsAppSendPanel } from "./WhatsAppButton.jsx";
import { Eyebrow } from "./WizardFooter.jsx";
import { Svg, PosterTitle } from "./ui.jsx";
import { withFree, noteMade } from "./Account.jsx";
import { useEffect } from "react";
import { BoardStage, DownloadItem } from "./TabMenu.jsx";
import { exportMenuPNG, exportMenuJPG, exportMenuPDF, exportMenuCSV, printMenu, toggleFullScreenBoard, menuCardDataUrl, publishWithPremium } from "./menuExport.js";

// One row of format buttons under a preview: PNG · JPG · PDF (· SVG)
function Formats({ label, items }) {
  return (
    <div className="dlp-fmt" role="group" aria-label={"Download " + label}>
      <span className="dlp-fmt-lab"><Download aria-hidden="true" />Download</span>
      {items.map(([fmt, onClick]) => (
        <button key={fmt} type="button" onClick={onClick} title={`Download ${label} as ${fmt}`}>{fmt}</button>
      ))}
    </div>
  );
}

// LAST PAGE: each preview with its downloads right under it, then "Go to your dashboard"
export default function TabDownload() {
  const def = STEP_DEFS.download;
  const s = useStudio();
  const g = s.goals;
  const logo = selectedLogoInfo(s.selectedLogo, s.myLogo);
  const svg = logo.generate(s.brand);
  const base = fileBase(s.brand.name);
  const logoFile = ext => `${base}_${logo.type}.${ext}`;
  // Logo downloads count toward the free plan's one logo (per restaurant name)
  const dlLogo = (fn, ext) => withFree("logo", s.brand.name, () => fn(svg, logoFile(ext)));

  const hasMenu = (g.menucard || g.onlinemenu || g.onlineorder) && s.menu.categories.length > 0;
  const hasRef = g.logo && s.hasLogo === false && !!s.reference.image;   // shared a logo they like on the design step
  const brief = () => downloadBriefPNG({
    brand: s.brand, reference: { ...s.reference, notes: s.styleText }, logoSvg: svg,
    chips: interpretStyleWords(s.styleText).chips,
    filename: `${base}_design_brief.png`
  });

  // Reaching this page = the free plan's one logo / menu card is made (per account, for this trip)
  useEffect(() => {
    noteMade([g.logo && "logo", g.menucard && hasMenu && "menucard"].filter(Boolean));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // "Send to WhatsApp" at the end: the logo, the menu card, and the QR code + online menu link.
  // The QR code needs the menu online: the send box publishes it first when it isn't yet.
  const live = s.editingSlug && (s.owner?.restaurants || []).find(r => r.slug === s.editingSlug);
  const wantsOnline = live || ((g.onlinemenu || g.onlineorder) && hasMenu);
  const waItems = [
    g.logo && { kind: "logo", label: "Logo", thumb: svg, makeImage: () => svgToJpegDataUrl(svg) },
    g.menucard && hasMenu && { kind: "menucard", label: "Menu card", Icon: BookOpen, makeImage: menuCardDataUrl },
    wantsOnline && { kind: "qr", label: "QR code + menu link", short: "QR code", Icon: QrCode, needsLink: true, makeImage: async link => canvasToJpegDataUrl(
      await qrCardCanvas({ qrUrl: await qrDataUrl(link, { width: 400, dark: "#1c1917" }), brand: s.brand,
        title: "SCAN FOR MENU", lines: ["Point your phone camera at the code"] })) }
  ].filter(Boolean);
  // Every message carries the online menu link ({{3}}) once the menu is live
  const menuLink = { url: live?.url || "", publish: () => publishWithPremium(s.brand, s.menu) };

  // "You have created:" one line per thing the person made
  const dishes = s.menu.categories.reduce((n, c) => n + c.items.length, 0);
  const menuSize = `${dishes} dish${dishes === 1 ? "" : "es"} in ${s.menu.categories.length} section${s.menu.categories.length === 1 ? "" : "s"}`;
  const made = [
    g.logo && [PenTool, "Logo", s.selectedLogo.kind === "custom" ? "Your own logo, adjusted" : logo.title],
    hasRef && [FileText, "Design brief", "The logo you liked and your notes, for a designer"],
    g.menucard && hasMenu && [BookOpen, "Menu card", menuSize + ", for print and TV"],
    g.onlinemenu && hasMenu && [Smartphone, "Online menu", "A QR menu customers open on their phones"],
    g.onlineorder && hasMenu && [ShoppingBag, "Online ordering", "Table orders that go to your Orders screen"]
  ].filter(Boolean);

  const group = (title, sub, children) => (
    <section className="dlp-group">
      <div className="dlp-group-head"><h2>{title}</h2><span>{sub}</span></div>
      <div className="dlp-list">{children}</div>
    </section>
  );

  return (
    <div id="tab-download" className="animate-fade-in">
      <div className="page-head">
        <Eyebrow />
        <h1 className="display page-title"><PosterTitle text={def.title} /></h1>
        <p className="q-sub">{def.sub}</p>
      </div>

      <div className={"dlp" + (hasMenu || g.logo ? "" : " dlp-single")}>
        {/* Previews, each with its downloads right under it */}
        {(g.logo || hasMenu) && (
          <aside className="dlp-previews">
            {g.logo && (
              <figure className="dlp-prev dlp-prev-logo">
                <Svg className="dlp-logo" markup={svg} />
                <Formats label="logo" items={[
                  ["PNG", dlLogo(downloadSVGasPNG, "png")],
                  ["JPG", dlLogo(downloadSVGasJPG, "jpg")],
                  ["PDF", dlLogo(downloadSVGasPDF, "pdf")],
                  ["SVG", dlLogo(downloadSVG, "svg")]
                ]} />
              </figure>
            )}
            {hasMenu && (
              <figure className="dlp-prev dlp-prev-menu">
                <BoardStage stageClass="dlp-stage" />
                <Formats label="menu" items={[["PNG", exportMenuPNG], ["JPG", exportMenuJPG], ["PDF", exportMenuPDF]]} />
              </figure>
            )}
            {hasMenu && (
              <div className="dlp-list dlp-menu-more">
                <DownloadItem Icon={Printer} title="Print menu card" sub="Print it on paper" onClick={printMenu} />
                <DownloadItem Icon={Tv} title="TV display" sub="Full screen for a TV behind the counter" onClick={toggleFullScreenBoard} />
                <DownloadItem id="dlMenuCsv" Icon={FileSpreadsheet} title="Dish list (CSV)" sub="Open in Excel or your billing system" onClick={exportMenuCSV} />
              </div>
            )}
          </aside>
        )}

        <div className="dlp-groups">
          {made.length > 0 && (
            <section className="made" aria-labelledby="madeHead">
              <h2 id="madeHead">You have created</h2>
              <ul>
                {made.map(([Icon, title, sub]) => (
                  <li key={title}>
                    <span className="made-ico"><Icon aria-hidden="true" /></span>
                    <span className="made-txt"><b>{title}</b><small>{sub}</small></span>
                    <span className="made-check" aria-hidden="true"><Check /></span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hasRef && group("Design brief", "The logo you liked, your notes and colours in one page", <>
            <DownloadItem id="dlBrief" Icon={FileText} title="Design brief (PNG)" sub="Share it with a designer or printer" onClick={brief} />
          </>)}


          {!g.logo && !hasMenu && <p className="q-sub">Nothing to download yet. Go back and add your menu.</p>}

          <WhatsAppSendPanel items={waItems} menuLink={menuLink} />

          <button type="button" className="dash-go" onClick={s.openDashboard}>Go to your dashboard</button>
        </div>
      </div>
    </div>
  );
}
