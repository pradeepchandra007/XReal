Deno.serve(() => {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0">
<title>Payment Successful</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #0f1923;
  color: #fff;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  padding: 24px;
  text-align: center;
}
.circle {
  width: 80px; height: 80px;
  border-radius: 50%;
  background: #16a34a;
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 24px;
}
.check {
  width: 36px; height: 36px;
  stroke: white; fill: none;
  stroke-width: 3; stroke-linecap: round; stroke-linejoin: round;
}
h1 { font-size: 22px; font-weight: 700; margin-bottom: 8px; }
p { font-size: 14px; color: #94a3b8; margin-bottom: 32px; line-height: 1.5; }
.btn {
  display: inline-block;
  background: #2563eb;
  color: #fff;
  padding: 14px 32px;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  -webkit-tap-highlight-color: transparent;
}
</style>
</head>
<body>
<div class="circle">
  <svg class="check" viewBox="0 0 24 24">
    <polyline points="20 6 9 17 4 12"/>
  </svg>
</div>
<h1>Payment Successful</h1>
<p>Your payment is complete.<br>Return to XReal to finish submitting your listing.</p>
<a class="btn" href="xreal://payment-callback">Return to XReal App</a>
<script>
  setTimeout(function() { window.close(); }, 3000);
</script>
</body>
</html>`

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})
