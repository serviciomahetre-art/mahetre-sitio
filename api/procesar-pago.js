// Checkout Bricks vía Orders API: la app es Checkout API (API de Orders),
// por eso el cobro va a POST /v1/orders y no a /v1/payments (esa ruta
// rechaza las credenciales APP_USR de prueba con 401 código 7).
import crypto from "node:crypto";
export default async function handler(req, res) {
  if (req.method === "GET") return res.status(200).json({ ok: true, modo: "prueba", servicio: "procesar-pago-bricks-orders" });
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Método no permitido" });
  const tokenAcceso = process.env.MERCADOPAGO_ACCESS_TOKEN || "";
  if (!tokenAcceso) return res.status(500).json({ ok: false, error: "Falta MERCADOPAGO_ACCESS_TOKEN en Vercel" });
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const folio = String(body.folio || "").trim();
  const total = Number(body.total);
  let correo = String(body.correo || body.payer?.email || "").trim();
  const cardToken = String(body.token || "").trim();
  const paymentMethodId = String(body.payment_method_id || "").trim();
  // 3 meses sin intereses solo desde $1,999; menor, 1 pago.
  const mesesPedidos = parseInt(body.installments, 10) || 1;
  const installments = total >= 1999 && mesesPedidos >= 3 ? 3 : 1;
  if (correo.endsWith("@testuser.com")) correo = "comprador.prueba@mahetre.mx";
  if (!/^MAH-2026-\d{6}$/.test(folio)) return res.status(400).json({ ok: false, error: "Folio inválido", folio });
  if (!Number.isFinite(total) || total <= 0 || total > 1000000) return res.status(400).json({ ok: false, error: "Total inválido", folio });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return res.status(400).json({ ok: false, error: "Correo del pagador inválido", folio });
  if (!cardToken || !paymentMethodId) return res.status(400).json({ ok: false, error: "Faltan token o método de pago de la tarjeta", folio });
  const monto = (Math.round(total * 100) / 100).toFixed(2);
  const tipo = body.payment_type_id === "debit_card" ? "debit_card" : "credit_card";
  const orden = { type: "online", processing_mode: "automatic", external_reference: folio, total_amount: monto,
    description: String(body.descripcion || `Pedido MAHETRE Group ${folio}`).slice(0, 200),
    payer: { email: correo },
    transactions: { payments: [{ amount: monto, payment_method: { id: paymentMethodId, type: tipo, token: cardToken, installments, statement_descriptor: "MAHETRE" } }] } };
  const idempotency = folio + "-" + crypto.createHash("sha256").update(cardToken).digest("hex").slice(0, 24);
  try {
    const r = await fetch("https://api.mercadopago.com/v1/orders", { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenAcceso}`, "X-Idempotency-Key": idempotency },
      body: JSON.stringify(orden) });
    const d = await r.json().catch(() => ({}));
    const pago = d?.transactions?.payments?.[0] || {};
    if (!r.ok) {
      console.log("MP_BRICK_ORDER_ERROR", JSON.stringify({ folio, mp_status: r.status, message: d.message, cause: d.cause, errors: d.errors }));
      return res.status(502).json({ ok: false, folio, mp_status: r.status, error: "Mercado Pago rechazó la creación del pago",
        detalle: d.message || "", causa: d.cause || d.errors || null, status: d.status || null, status_detail: d.status_detail || null });
    }
    const aprobado = d.status === "processed" || pago.status === "processed" || d.status === "approved";
    console.log("MP_BRICK_ORDER_OK", JSON.stringify({ folio, id: d.id, status: d.status, status_detail: d.status_detail, pago_status: pago.status, amount: d.total_amount, installments }));
    return res.status(200).json({ ok: true, folio, id: d.id, status: aprobado ? "approved" : (d.status || pago.status || null),
      status_detail: d.status_detail || pago.status_detail || null, transaction_amount: Number(d.total_amount || total), payment_method_id: paymentMethodId, installments });
  } catch (e) {
    console.log("MP_BRICK_ORDER_RED", JSON.stringify({ folio, error: String(e && e.message || e) }));
    return res.status(502).json({ ok: false, folio, error: "Error de red al contactar Mercado Pago", detalle: String(e && e.message || e) });
  }
}
