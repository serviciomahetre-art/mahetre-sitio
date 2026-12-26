// Checkout Bricks: crea el pago en servidor con el token de tarjeta del Brick.
// El Access Token vive solo en Vercel (MERCADOPAGO_ACCESS_TOKEN), nunca en el navegador.
import crypto from "node:crypto";

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, modo: "prueba", servicio: "procesar-pago-bricks" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método no permitido" });
  }

  const tokenAcceso = process.env.MERCADOPAGO_ACCESS_TOKEN || "";
  if (!tokenAcceso) {
    return res.status(500).json({ ok: false, error: "Falta MERCADOPAGO_ACCESS_TOKEN en Vercel" });
  }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  const folio = String(body.folio || "").trim();
  const total = Number(body.total);
  const correo = String(body.correo || body.payer?.email || "").trim();
  const cardToken = String(body.token || "").trim();
  const paymentMethodId = String(body.payment_method_id || "").trim();
  const installments = Math.max(1, Math.min(24, parseInt(body.installments, 10) || 1));

  if (!/^MAH-2026-\d{6}$/.test(folio)) {
    return res.status(400).json({ ok: false, error: "Folio inválido", folio });
  }
  if (!Number.isFinite(total) || total <= 0 || total > 1000000) {
    return res.status(400).json({ ok: false, error: "Total inválido", folio });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return res.status(400).json({ ok: false, error: "Correo del pagador inválido", folio });
  }
  if (!cardToken || !paymentMethodId) {
    return res.status(400).json({ ok: false, error: "Faltan token o método de pago de la tarjeta", folio });
  }

  const pago = {
    transaction_amount: Math.round(total * 100) / 100,
    token: cardToken,
    description: String(body.descripcion || `Pedido MAHETRE Group ${folio}`).slice(0, 200),
    installments,
    payment_method_id: paymentMethodId,
    external_reference: folio,
    statement_descriptor: "MAHETRE",
    binary_mode: true,
    payer: { email: correo },
  };
  if (body.issuer_id) pago.issuer_id = String(body.issuer_id);
  if (body.payer?.identification?.type && body.payer?.identification?.number) {
    pago.payer.identification = {
      type: String(body.payer.identification.type),
      number: String(body.payer.identification.number),
    };
  }

  // Idempotencia por folio + token: un reintento con tarjeta nueva no se bloquea,
  // y el mismo envío repetido no duplica el cargo.
  const idempotency = folio + "-" + crypto.createHash("sha256").update(cardToken).digest("hex").slice(0, 24);

  try {
    const r = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenAcceso}`,
        "X-Idempotency-Key": idempotency,
      },
      body: JSON.stringify(pago),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.log("MP_BRICK_PAGO_ERROR", JSON.stringify({ folio, mp_status: r.status, message: d.message, cause: d.cause }));
      return res.status(502).json({
        ok: false, folio, mp_status: r.status,
        error: "Mercado Pago rechazó la creación del pago",
        detalle: d.message || "", causa: d.cause || null,
        status: d.status || null, status_detail: d.status_detail || null,
      });
    }
    console.log("MP_BRICK_PAGO_OK", JSON.stringify({ folio, id: d.id, status: d.status, status_detail: d.status_detail, amount: d.transaction_amount }));
    return res.status(200).json({
      ok: true, folio, id: d.id, status: d.status, status_detail: d.status_detail,
      transaction_amount: d.transaction_amount, payment_method_id: d.payment_method_id,
    });
  } catch (e) {
    console.log("MP_BRICK_PAGO_RED", JSON.stringify({ folio, error: String(e && e.message || e) }));
    return res.status(502).json({ ok: false, folio, error: "Error de red al contactar Mercado Pago", detalle: String(e && e.message || e) });
  }
}
