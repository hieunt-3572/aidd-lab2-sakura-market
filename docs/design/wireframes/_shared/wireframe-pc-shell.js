// Fills the PC sidebar and header of every office-screen wireframe so the shell is defined once.
// Usage: <aside class="side" data-active="trades"></aside> and <header class="top" data-user=".." data-role=".." data-day=".." data-daystate=".."></header>
(function renderWireframeShell() {
  var NAV = [
    ["", [["home", "ホーム"], ["notice", "通知（3）"]]],
    ["参加者・ロット", [["participants", "参加者"], ["lots", "ロット"]]],
    ["取引", [["trades", "相対取引"], ["seri", "せり"], ["approvals", "取引承認"], ["corrections", "訂正申請"]]],
    ["引渡し", [["deliveries", "引渡し状況"], ["holds", "例外・保留"]]],
    ["照合・精算", [["settlement", "日次照合・締め"], ["payments", "入金日"], ["incentives", "完納奨励金"]]],
    ["管理", [["rules", "規程版"], ["reports", "帳票"], ["audit", "監査ログ"], ["users", "ユーザー・権限"], ["calendar", "市場カレンダー"]]]
  ];
  document.querySelectorAll("aside.side").forEach(function (aside) {
    var active = aside.getAttribute("data-active");
    var hidden = (aside.getAttribute("data-hidden") || "").split(",");
    var html = '<div class="brand">桜水産市場</div><div class="sub">取引管理システム</div>';
    NAV.forEach(function (g) {
      if (g[0]) html += '<div class="grp">' + g[0] + "</div>";
      g[1].forEach(function (it) {
        if (hidden.indexOf(it[0]) >= 0) return;
        html += '<a class="' + (it[0] === active ? "on" : "") + '">' + it[1] + "</a>";
      });
    });
    aside.innerHTML = html;
  });
  document.querySelectorAll("header.top").forEach(function (h) {
    var d = h.dataset;
    h.innerHTML =
      '<div class="grpx"><span class="bd solid">業務日 ' + (d.day || "2026-12-18（金）") + "</span>" +
      '<span class="bd">' + (d.daystate || "営業中") + "</span>" +
      '<span class="small muted">現在 ' + (d.now || "2026-12-18 09:42 JST") + "</span></div>" +
      '<div class="grpx"><span>🔔 3</span><span><b>' + (d.user || "佐々木 健") + "</b></span>" +
      '<span class="small muted">' + (d.role || "取引担当") + "</span>" +
      '<span class="btn sm">ログアウト</span></div>';
  });
})();
