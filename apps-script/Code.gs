// Duitku v3. Deploy from a bound spreadsheet as a Web app.
// Keep the /exec URL private: anyone with it can read/write this backup.
function doGet() {
  return json({ ok: true, version: 3 });
}

function doPost(e) {
  var lock;
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.action === 'push') {
      lock = LockService.getScriptLock();
      lock.waitLock(10000);
      writeAll(body.data);
      return json({ ok: true, rows: body.data.transactions.length, version: 3 });
    }
    if (body.action === 'pull') return json({ ok: true, data: readAll() });
    return json({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function writeAll(d) {
  var tables = {
    transactions: ['id','date','type','amount','category','note','createdAt','categoryId','accountId','toAccountId'],
    accounts: ['id','name','kind','openingBalance','color','archived'],
    budgets: ['id','month','category','amount','categoryId'],
    bills: ['id','name','amount','category','dueDay','frequency','lastPaid','active','nextDueDate','categoryId','accountId','type','auto'],
    debts: ['id','kind','name','amount','paid','dueDate','note','createdAt','settledAt'],
    categories: ['id','name','icon','color','type']
  };
  Object.keys(tables).forEach(function(name) {
    if (!Array.isArray(d[name])) throw new Error('Invalid table: ' + name);
  });
  var ss = SpreadsheetApp.getActive();
  Object.keys(tables).forEach(function(name) {
    var headers = tables[name];
    var rows = d[name].map(function(row) {
      return headers.map(function(key) {
        var value = key === 'category' ? (row.categoryName || row.categoryId) : row[key];
        if (value == null) return '';
        // Prevent text notes or category names from becoming formulas.
        if (typeof value === 'string' && /^[=+@-]/.test(value)) return "'" + value;
        return value;
      });
    });
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clearContents();
    var range = sh.getRange(1, 1, rows.length + 1, headers.length);
    range.setNumberFormat('@');
    range.setValues([headers].concat(rows));
    sh.setFrozenRows(1);
  });
}

function readAll() {
  var ss = SpreadsheetApp.getActive();
  function rows(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return [];
    var values = sh.getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values.shift();
    return values.filter(function(row) { return row[0] !== ''; }).map(function(row) {
      var out = {};
      headers.forEach(function(key, i) { out[key] = row[i]; });
      return out;
    });
  }
  return {
    transactions: rows('transactions'),
    accounts: rows('accounts'),
    budgets: rows('budgets'),
    bills: rows('bills'),
    debts: rows('debts'),
    categories: rows('categories'),
    pulledAt: new Date().toISOString()
  };
}
