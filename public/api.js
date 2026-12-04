// Shared helpers for every page. Load it BEFORE the page's own script:
//   <script src="api.js"></script>


// every call to the server needs the same first steps
// send the request, parse the JSON, check for errors
async function api(url, options = {}) {
  let res;
  try{
    res = await fetch(url, {
      ...options, // spread syntax -- spread options first, then build headers from default/options headers
      headers: { 'Content-Type': 'application/json', ...options.headers},
    });
  } catch {
    // when the server is down/unreachable, fetch rejects
    // this gives the error message: "Failed to fetch".
    // this block catches, and makes the error more clear
    throw new Error('Could not reach the server');
  }
  const data = await res.json().catch(() => ({})); // read response body and parse as JSON. .catch() substitutes an empty object if the body isn't JSON, so the parse doesn't crash.
  // fetch doesn't reject on HTTP errors, so check the status and throw if status not OK
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// return a local time date string formatted 'YYYY-MM-DD' from a date object
function dateString(date) {
  const year = date.getFullYear();
  // date object months are 0 based: 0 - 11, so add one
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const newdate = `${year}-${month}-${day}`;
  return newdate;
}

// return a local time date string from today's date
function todayString() { return dateString(new Date()); }

function formatDate(str) {
  if (!str) return '';
  const [y, m, d] = str.split('-').map(Number);
  // date object months are 0 based. coming from a date string (1 based), we need to subtract 
  const date = new Date(y, m - 1, d);
  // parameters: locale (language and regional style): undefined (use browser settings)
  // weekday: 'short' (Friday becomes Fri)
  // month: 'short' (December becomes Dec)
  // day: 'numeric' (5)
  // no year param means year won't be displayed
  const displaydate = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return displaydate;
}