import { validateCoupon } from '../services/couponService.mjs';

export function registerCouponRoutes(router) {
  // POST /api/coupons/validate
  router.post('/api/coupons/validate', async (req, res) => {
    const { code, cartTotal = 0, email } = req.body || {};
    if (!code) {
      return res.error('Coupon code is required', 400);
    }

    try {
      const result = await validateCoupon({
        code,
        cartTotal: Number(cartTotal) || 0,
        email: email || (req.user ? req.user.email : ''),
        userId: req.user ? req.user.id : null
      });

      if (!result.valid) {
        return res.error(result.error, 400);
      }

      return res.success(result);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });
}
