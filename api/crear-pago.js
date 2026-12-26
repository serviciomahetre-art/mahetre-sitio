// MAHETRE Group — Checkout Pro en PRUEBA (sandbox, sin cobro real).
// Lee MERCADOPAGO_ACCESS_TOKEN (producción) de Vercel y devuelve
// sandbox_init_point para checkout de prueba.
module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, modo: "prueba", servicio: "crear-pago" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido" });
  }
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) {
    return res.status(500).json({ error: "Falta MERCADOPAGO_ACCESS_TOKEN en Vercel" });
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};
  const folio = String(body.folio || "").trim();
  const total = Number(body.total);
  if (!/^MAH-2026-\d{6}$/.test(folio)) {
    return res.status(400).json({ error: "Folio inválido" });
  }
  if (!Number.isFinite(total) || total <= 0 || total > 100000) {
    return res.status(400).json({ error: "Total inválido" });
  }
  const host = req.headers["x-forwarded-host"] || req.headers.host || "mahetregroupcommx.vercel.app";
  const base = "https://" + host;
  const preferencia = {
    items: [{
      title: String(body.descripcion || ("Pedido MAHETRE Group " + folio)).slice(0, 120),
      quantity: 1,
      currency_id: "MXN",
      unit_price: Math.round(total * 100) / 100
    }],
    external_reference: folio,
    // Preferencia mínima Checkout Pro (API Preferences): solo items,
    // external_reference, back_urls y auto_return, sin payment_methods.
    back_urls: {
      success: base + "/productos.html?pago=approved&folio=" + encodeURIComponent(folio),
      failure: base + "/productos.html?pago=failure&folio=" + encodeURIComponent(folio),
      pending: base + "/productos.html?pago=pending&folio=" + encodeURIComponent(folio)
    },
    auto_return: "approved"
  };
  try {
    const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify(preferencia)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("MP_PREFERENCIA_ERROR", JSON.stringify({folio,total,mp_status:r.status,mp_error:d.error||null,mp_message:d.message||null,mp_cause:d.cause||null,token_es_test:token.startsWith("TEST-")}));
      return res.status(502).json({
        error: "Mercado Pago rechazó la preferencia",
        folio, mp_status: r.status, mp_error: d.error||null,
        detalle: d.message || d.error || r.status, causa: d.cause||null,
        token_es_test: token.startsWith("TEST-")
      });
    }
    console.log("MP_PREFERENCIA_OK", JSON.stringify({folio,total,preference_id:d.id,collector_id:d.collector_id||null,token_es_test:token.startsWith("TEST-")}));
    return res.status(200).json({
      ok: true, modo: "prueba", folio, total,
      id: d.id, collector_id: d.collector_id||null,
      token_es_test: token.startsWith("TEST-"),
      sandbox_init_point: d.sandbox_init_point, init_point: d.init_point
    });
  } catch (e) {
    console.error("MP_RED_ERROR", JSON.stringify({folio,total,error:String(e&&e.message||e)})); return res.status(502).json({ error: "No se pudo conectar con Mercado Pago", folio, detalle: String(e&&e.message||e) });
  }
};
