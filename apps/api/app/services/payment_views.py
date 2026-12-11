from app.models.payment_intent import PaymentIntent
from app.schemas.payment import PaymentIntentOut


def payment_intent_out(intent: PaymentIntent) -> PaymentIntentOut:
    view = PaymentIntentOut.model_validate(intent)
    sale_status = intent.sale.status if intent.sale is not None else None
    return view.model_copy(update={"sale_status": sale_status})
