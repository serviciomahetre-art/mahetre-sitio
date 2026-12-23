// MAHETRE Group — Checkout Pro en MODO PRUEBA (sin cobro real).
// Usa MP_TEST_ACCESS_TOKEN de Vercel. Para pasar a producción se cambia
// el token por MP_ACCESS_TOKEN en una actualización posterior aprobada.
module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, modo: "prueba", servicio: "crear-pago" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido" });
  }
  const token = process.env.MP_TEST_ACCESS_TOKEN;
  if (!token) {
    return res.status(500).json({ error: "Falta MP_TEST_ACCESS_TOKEN en Vercel" });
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
    // Modo prueba: payer con la cuenta compradora de prueba. Un correo
    // real provoca "Oh no, algo anduvo mal" en sandbox_init_point.
    payer: { email: "test_user_3104969270540339896@testuser.com" },
    binary_mode: true,
    payment_methods: {
      installments: 1,
      excluded_payment_types: [{ id: "ticket" }, { id: "atm" }]
    },
    back_urls: {
      success: base + "/productos.html?pago=approved&folio=" + encodeURIComponent(folio),
      failure: base + "/productos.html?pago=failure&folio=" + encodeURIComponent(folio),
      pending: base + "/productos.html?pago=pending&folio=" + encodeURIComponent(folio)
    },
    auto_return: "approved",
    statement_descriptor: "MAHETRE"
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
      return res.status(502).json({
        error: "Mercado Pago rechazó la preferencia",
        detalle: d.message || d.error || r.status
      });
    }
    return res.status(200).json({
      ok: true,
      modo: "prueba",
      id: d.id,
      init_point: d.init_point,
      sandbox_init_point: d.sandbox_init_point
    });
  } catch (e) {
    return res.status(502).json({ error: "No se pudo conectar con Mercado Pago" });
  }
};
