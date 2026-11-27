function doGet(e) {
  return json({ ok: true, data: readAll() });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.action === 'push') {
      writeAll(body.data);
      return json({ ok: true, rows: (body.data.transactions || []).length });
    }
    if (body.action === 'pull') {
      return json({ ok: true, data: readAll() });
    }
    return json({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sheet(name, headers) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
  }
  return sh;
}

function writeAll(d) {
  var sh = sheet('transactions', ['id','date','type','amount','category','note','createdAt']);
  sh.clear();
  sh.appendRow(['id','date','type','amount','category','note','createdAt']);
  (d.transactions || []).forEach(function(t) {
    sh.appendRow([t.id, t.date, t.type, t.amount, t.categoryName || t.categoryId, t.note, t.createdAt]);
  });

  var sb = sheet('budgets', ['id','month','category','amount']);
  sb.clear();
  sb.appendRow(['id','month','category','amount']);
  (d.budgets || []).forEach(function(b) {
    sb.appendRow([b.id, b.month, b.categoryName || b.categoryId, b.amount]);
  });

  var sr = sheet('bills', ['id','name','amount','category','dueDay','frequency','lastPaid','active']);
  sr.clear();
  sr.appendRow(['id','name','amount','category','dueDay','frequency','lastPaid','active']);
  (d.bills || []).forEach(function(b) {
    sr.appendRow([b.id, b.name, b.amount, b.categoryName || b.categoryId,
                  b.dueDay, b.frequency, b.lastPaid, b.active]);
  });

  var sc = sheet('categories', ['id','name','emoji','color','type']);
  sc.clear();
  sc.appendRow(['id','name','emoji','color','type']);
  (d.categories || []).forEach(function(c) {
    sc.appendRow([c.id, c.name, c.emoji, c.color, c.type]);
  });
}

function readAll() {
  var ss = SpreadsheetApp.getActive();
  function rows(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return [];
    var v = sh.getDataRange().getValues();
    if (v.length < 2) return [];
    var head = v.shift();
    return v.filter(function(r){ return r[0] !== ''; }).map(function(r) {
      var o = {};
      head.forEach(function(h, i) { o[h] = r[i]; });
      return o;
    });
  }
  return {
    transactions: rows('transactions'),
    budgets: rows('budgets'),
    bills: rows('bills'),
    categories: rows('categories'),
    pulledAt: new Date().toISOString()
  };
}
