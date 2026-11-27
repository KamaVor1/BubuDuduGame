export function materials(coupon, { required }) {
  required(coupon?.title, 'post.title')
  required(coupon?.invitation, 'post.invitation')
  return []
}
