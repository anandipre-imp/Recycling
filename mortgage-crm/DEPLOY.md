# Deploying the Mortgage CRM on Railway under the realty CRM

The mortgage CRM runs as its **own Railway service**. The realty CRM only forwards one path,
`/mortgage-crm/*`, to it. Nothing else in the realty CRM changes, and removing that one route
undoes everything.

```
browser ──► realty CRM (existing service)
              ├── /…                 → realty CRM, unchanged
              └── /mortgage-crm/*    → forwarded to ──► mortgage-crm service (new)
```

## 1. Create the mortgage CRM service

In the **same Railway project** as the realty CRM:

1. **New → GitHub Repo →** `anandipre-imp/Recycling`.
2. In the new service's **Settings**:
   - **Root Directory:** `mortgage-crm`
   - **Branch:** `claude/youthful-thompson-750u2w` (or `main`, once this folder is merged there)
   - Rename the service to `mortgage-crm`.
3. In **Variables**, add `PORT` = `8080`, so the address other services use stays fixed.
4. Deploy. The health check is `/healthz`. Railway installs nothing: the server has no dependencies.

To check it on its own, generate a Railway domain for the service and open `https://<that-domain>/mortgage-crm/`.
You can remove that public domain afterwards: the realty CRM reaches the service over Railway's private network.

## 2. Forward `/mortgage-crm` from the realty CRM

Add one variable to the **realty CRM** service:

```
MORTGAGE_CRM_URL = http://mortgage-crm.railway.internal:8080
```

Then add the route for the realty CRM's framework. Put it **before** login checks, security-header
middleware, static files and any catch-all route, so none of them touch it.

**Express / Node (no extra package, Node 18+):**

```js
// Mortgage CRM: forward /mortgage-crm/* to the separate service
app.use('/mortgage-crm', async (req, res) => {
  try {
    const r = await fetch(process.env.MORTGAGE_CRM_URL + '/mortgage-crm' + (req.url === '/' ? '/' : req.url), { redirect: 'manual' });
    res.status(r.status);
    r.headers.forEach((v, k) => { if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(k)) res.setHeader(k, v); });
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.status(502).send('Mortgage CRM is unavailable right now.');
  }
});
```

**Next.js** (`next.config.js`):

```js
async rewrites() {
  return [
    { source: '/mortgage-crm', destination: `${process.env.MORTGAGE_CRM_URL}/mortgage-crm/` },
    { source: '/mortgage-crm/:path*', destination: `${process.env.MORTGAGE_CRM_URL}/mortgage-crm/:path*` },
  ];
}
```
If the realty CRM has `middleware.js` (for example for login), leave `/mortgage-crm` out of its `matcher`.

**Nginx / Caddy in front:** forward `location /mortgage-crm/` to `MORTGAGE_CRM_URL` without stripping the path.

## 3. Checks before going live

- **Order of routes:** the forward must come before the realty CRM's catch-all or "page not found" route.
- **Service worker:** if the realty CRM registers one at `/`, make it ignore `/mortgage-crm/`, or it may serve stale pages.
- **Security headers:** the mortgage CRM sends its own (it needs `cdnjs.cloudflare.com` and Google Fonts).
  Don't let the realty CRM overwrite them on this path.
- **Login (optional):** to keep the mortgage CRM behind the realty CRM's login, put the route *after* the
  login check instead of before it.
- **Browser storage:** the mortgage CRM only uses the keys `mortgagecrm.v2` and `mcrm.fbname`. It never reads
  or clears the realty CRM's storage or cookies.

## Rolling back

Delete the route (and the `MORTGAGE_CRM_URL` variable) from the realty CRM and redeploy it. The mortgage CRM
service can stay or be removed separately.

## Updating the mortgage CRM

Push a new `index.html` to the branch the service tracks. Railway redeploys only the mortgage CRM service;
the realty CRM is not rebuilt.
