import * as cod from './cod.mjs';
import * as upi from './upi.mjs';
import * as razorpay from './razorpay.mjs';

const providers = {
  cod,
  COD: cod,
  upi,
  UPI: upi,
  razorpay,
  RAZORPAY: razorpay
};

export function getPaymentProvider(method) {
  const provider = providers[method];
  if (!provider) {
    throw new Error(`Unsupported payment method: ${method}`);
  }
  return provider;
}

export { cod, upi, razorpay };
