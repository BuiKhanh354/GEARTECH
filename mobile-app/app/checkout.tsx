import { useEffect, useState } from 'react'
import { Alert, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { cartService } from '../services/cartService'
import { orderService } from '../services/orderService'
import { buildCheckoutOrderPayload, getSelectedCheckoutItems } from '../services/checkoutHelpers'
import { resolveImageUri } from '../utils/image'
import { ErrorView, LoadingView } from '../components/StateViews'
import { Card, Input, PrimaryButton } from '../components/ui'
import { confirmAsync } from '../components/confirm'
import { elevation, formatPrice, palette, radius, spacing, type } from '../constants/theme'
import { useAuthStore } from '../store/authStore'
import { useCartStore } from '../store/cartStore'
import type { Order } from '../types/api'

interface PlacedOrderState {
  orders: Order[]
  message: string
  paymentMethod: 'COD' | 'BANK_TRANSFER'
  totalAmount: number
  receiverName: string
  receiverPhone: string
  addressLine: string
}

// =============================================================================
// MÀN HÌNH THANH TOÁN & ĐẶT HÀNG (v3)
// - Bố cục chuẩn TMĐT: Địa chỉ nhận hàng -> Sản phẩm -> Thanh toán -> Chi tiết giá
// - Thanh đáy gọn gàng: Tổng tiền bên trái + Nút Đặt hàng nổi bật bên phải
// =============================================================================
export default function CheckoutScreen() {
  const token = useAuthStore((s) => s.token)
  const resetCartCount = useCartStore((s) => s.reset)
  const queryClient = useQueryClient()

  const [receiverName, setReceiverName] = useState('')
  const [receiverPhone, setReceiverPhone] = useState('')
  const [detailAddress, setDetailAddress] = useState('')
  const [province, setProvince] = useState('')
  const [note, setNote] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'BANK_TRANSFER'>('COD')
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({})
  const [placedOrder, setPlacedOrder] = useState<PlacedOrderState | null>(null)
  const [countdown, setCountdown] = useState(3)

  // Địa chỉ giao hàng mặc định từ hồ sơ (GET /api/customers/checkout-info)
  const checkoutInfo = useQuery({
    queryKey: ['checkout-info'],
    queryFn: () => orderService.getCheckoutInfo(),
    enabled: Boolean(token)
  })

  const cart = useQuery({
    queryKey: ['cart'],
    queryFn: () => cartService.getCart(),
    enabled: Boolean(token)
  })

  useEffect(() => {
    const info = checkoutInfo.data
    if (info) {
      setReceiverName((v) => v || info.shippingAddress?.receiverName || info.name || '')
      setReceiverPhone((v) => v || info.shippingAddress?.receiverPhone || info.phone || '')
      setDetailAddress((v) => v || info.shippingAddress?.detailAddress || '')
      setProvince((v) => v || info.shippingAddress?.province || '')
    }
  }, [checkoutInfo.data])

  const createOrder = useMutation({
    mutationFn: () => orderService.createOrder(buildCheckoutOrderPayload(cart.data, {
      receiverName,
      receiverPhone,
      detailAddress,
      province,
      paymentMethod,
      note
    })),
    onSuccess: (res) => {
      resetCartCount()
      queryClient.invalidateQueries({ queryKey: ['cart'] })
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      const createdOrders = Array.isArray(res.orders) ? res.orders : []
      const computedTotal = createdOrders.reduce(
        (sum, ord) => sum + Number(ord.finalAmount ?? ord.totalAmount ?? 0),
        0
      )
      setCountdown(3)
      setPlacedOrder({
        orders: createdOrders,
        message: res.message ?? 'Đơn hàng của bạn đã được ghi nhận vào hệ thống.',
        paymentMethod,
        totalAmount: computedTotal > 0 ? computedTotal : (cart.data?.subtotal ?? 0),
        receiverName: receiverName.trim(),
        receiverPhone: receiverPhone.trim(),
        addressLine: [detailAddress.trim(), province.trim()].filter(Boolean).join(', ')
      })
    },
    onError: (err: Error) => Alert.alert('Đặt hàng thất bại', err.message)
  })

  // Tự động chuyển sang trang chi tiết đơn hàng sau 3 giây khi đặt hàng thành công
  useEffect(() => {
    if (!placedOrder) return
    const firstOrderId = placedOrder.orders[0]?._id
    const targetRoute = firstOrderId ? `/orders/${firstOrderId}` : '/orders'

    if (countdown <= 0) {
      router.replace(targetRoute as any)
      return
    }
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [placedOrder, countdown])

  const handleSubmit = async () => {
    if (!receiverName.trim() || !receiverPhone.trim() || !detailAddress.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng điền đầy đủ họ tên, số điện thoại và địa chỉ nhận hàng.')
      return
    }
    const ok = await confirmAsync(
      'Xác nhận đặt hàng',
      `Hình thức: ${paymentMethod === 'COD' ? 'Thanh toán khi nhận (COD)' : 'Chuyển khoản ngân hàng'}.\nTổng thanh toán: ${formatPrice(subtotal)}.`
    )
    if (ok) createOrder.mutate()
  }

  if (!token) {
    return (
      <SafeAreaView style={styles.safe}>
        <ErrorView message="Bạn chưa đăng nhập." />
      </SafeAreaView>
    )
  }

  // Màn hình Đặt hàng thành công -> tự động chuyển về Chi tiết đơn hàng
  if (placedOrder) {
    const firstOrderId = placedOrder.orders[0]?._id
    const orderDetailRoute = (firstOrderId ? `/orders/${firstOrderId}` : '/orders') as any

    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.successWrap} showsVerticalScrollIndicator={false}>
          <View style={styles.successIconRing}>
            <Ionicons name="checkmark-circle" size={64} color={palette.success} />
          </View>

          <Text style={styles.successTitle}>Đặt hàng thành công!</Text>
          <Text style={styles.successSubtitle}>{placedOrder.message}</Text>

          <Card style={styles.successCard}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Mã đơn hàng</Text>
              <Text style={styles.summaryValue}>
                {firstOrderId ? `#${firstOrderId.slice(-8).toUpperCase()}` : 'Đang cập nhật'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Phương thức</Text>
              <Text style={styles.summaryValue}>
                {placedOrder.paymentMethod === 'COD' ? 'Thanh toán khi nhận (COD)' : 'Chuyển khoản ngân hàng'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Người nhận</Text>
              <Text style={styles.summaryValue}>
                {placedOrder.receiverName} • {placedOrder.receiverPhone}
              </Text>
            </View>
            {placedOrder.addressLine ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Giao tới</Text>
                <Text style={[styles.summaryValue, { flex: 1, textAlign: 'right', marginLeft: 12 }]} numberOfLines={2}>
                  {placedOrder.addressLine}
                </Text>
              </View>
            ) : null}
            <View style={styles.divider} />
            <View style={styles.summaryRow}>
              <Text style={styles.totalLabel}>Tổng thanh toán</Text>
              <Text style={styles.totalValue}>{formatPrice(placedOrder.totalAmount)}</Text>
            </View>
          </Card>

          {placedOrder.paymentMethod === 'BANK_TRANSFER' ? (
            <Card style={styles.bankBox}>
              <View style={styles.bankHeader}>
                <Ionicons name="card-outline" size={16} color={palette.info} />
                <Text style={styles.bankTitle}>Thông tin chuyển khoản</Text>
              </View>
              <Text style={styles.bankLine}>Ngân hàng: MB Bank • STK: 0987 654 321</Text>
              <Text style={styles.bankLine}>Chủ TK: CONG TY GEARTECH VIETNAM</Text>
              <Text style={styles.bankLine}>
                Nội dung: {firstOrderId ? `GT ${firstOrderId.slice(-8).toUpperCase()}` : 'Thanh toan GearTech'}
              </Text>
            </Card>
          ) : null}

          <View style={styles.redirectBanner}>
            <Ionicons name="time-outline" size={15} color={palette.brand} />
            <Text style={styles.redirectText}>
              Đang chuyển sang chi tiết đơn hàng sau {countdown}s...
            </Text>
          </View>

          <View style={styles.successActions}>
            <PrimaryButton
              label="Xem chi tiết đơn hàng"
              variant="primary"
              icon="receipt-outline"
              onPress={() => router.replace(orderDetailRoute)}
            />
            <PrimaryButton
              label="Về trang chủ"
              variant="outline"
              icon="home-outline"
              onPress={() => router.replace('/(tabs)')}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    )
  }

  if (cart.isLoading || checkoutInfo.isLoading) return <LoadingView label="Đang chuẩn bị đơn hàng..." />
  if (cart.isError) {
    return <ErrorView message="Không tải được dữ liệu giỏ hàng." onRetry={() => cart.refetch()} />
  }

  const cartData = cart.data
  const selectedItems = getSelectedCheckoutItems(cartData)

  if (selectedItems.length === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <ErrorView message="Không có sản phẩm khả dụng để thanh toán." />
      </SafeAreaView>
    )
  }

  const subtotal = cartData?.subtotal ?? 0
  const totalQty = selectedItems.reduce((sum, item) => sum + (item.quantity || 1), 0)

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Địa chỉ nhận hàng */}
          <Card style={styles.sectionCard}>
            <View style={styles.cardHeader}>
              <View style={styles.headerIconBox}>
                <Ionicons name="location" size={15} color={palette.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeaderTitle}>Địa chỉ nhận hàng</Text>
                <Text style={styles.cardHeaderSub}>Thông tin liên hệ và giao hàng</Text>
              </View>
            </View>

            <View style={styles.twoColRow}>
              <View style={styles.colHalf}>
                <Input
                  label="Họ tên người nhận *"
                  value={receiverName}
                  onChangeText={setReceiverName}
                  placeholder="Nguyễn Văn A"
                />
              </View>
              <View style={styles.colHalf}>
                <Input
                  label="Số điện thoại *"
                  value={receiverPhone}
                  onChangeText={setReceiverPhone}
                  placeholder="09xx xxx xxx"
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            <Input
              label="Tỉnh / Thành phố"
              value={province}
              onChangeText={setProvince}
              placeholder="TP. Hồ Chí Minh, Hà Nội..."
            />

            <Input
              label="Địa chỉ chi tiết *"
              value={detailAddress}
              onChangeText={setDetailAddress}
              placeholder="Số nhà, tên đường, phường/xã..."
              multiline
              style={styles.multilineInput}
            />

            <Input
              label="Ghi chú giao hàng (tùy chọn)"
              value={note}
              onChangeText={setNote}
              placeholder="Giao giờ hành chính, gọi trước khi đến..."
            />
          </Card>

          {/* 2. Sản phẩm đặt mua */}
          <Card style={styles.sectionCard}>
            <View style={styles.cardHeader}>
              <View style={styles.headerIconBox}>
                <Ionicons name="bag-check" size={15} color={palette.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeaderTitle}>Sản phẩm đặt mua</Text>
                <Text style={styles.cardHeaderSub}>
                  {selectedItems.length} mặt hàng ({totalQty} sản phẩm)
                </Text>
              </View>
            </View>

            {selectedItems.map((item, idx) => {
              const unitPrice = item.currentPrice ?? item.price ?? 0
              const isLast = idx === selectedItems.length - 1
              const imgUri = resolveImageUri(item.imageEmoji)
              const showImage = Boolean(imgUri && !failedImages[item._id])
              return (
                <View key={item._id} style={[styles.itemRow, !isLast && styles.itemRowBorder]}>
                  <View style={styles.itemThumb}>
                    {showImage ? (
                      <Image
                        source={{ uri: imgUri! }}
                        style={styles.itemThumbImg}
                        resizeMode="cover"
                        onError={() => setFailedImages((prev) => ({ ...prev, [item._id]: true }))}
                      />
                    ) : item.imageEmoji && !imgUri ? (
                      <Text style={styles.itemThumbEmoji}>{item.imageEmoji}</Text>
                    ) : (
                      <Ionicons name="cube-outline" size={20} color={palette.faint} />
                    )}
                  </View>

                  <View style={styles.itemBody}>
                    <Text style={styles.itemName} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <View style={styles.itemMetaRow}>
                      {item.shop?.name ? (
                        <Text style={styles.itemShop} numberOfLines={1}>
                          {item.shop.name}
                        </Text>
                      ) : null}
                      {item.variant ? (
                        <View style={styles.variantChip}>
                          <Text style={styles.variantText}>{item.variant}</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.itemPriceRow}>
                      <Text style={styles.itemUnit}>
                        {formatPrice(unitPrice)} × {item.quantity}
                      </Text>
                      <Text style={styles.itemPrice}>{formatPrice(item.lineTotal)}</Text>
                    </View>
                  </View>
                </View>
              )
            })}
          </Card>

          {/* 3. Phương thức thanh toán */}
          <Card style={styles.sectionCard}>
            <View style={styles.cardHeader}>
              <View style={styles.headerIconBox}>
                <Ionicons name="wallet" size={15} color={palette.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardHeaderTitle}>Phương thức thanh toán</Text>
                <Text style={styles.cardHeaderSub}>Chọn hình thức phù hợp với bạn</Text>
              </View>
            </View>

            <View style={{ gap: spacing.sm }}>
              {([
                {
                  id: 'COD' as const,
                  icon: 'cash-outline' as const,
                  title: 'Thanh toán khi nhận hàng (COD)',
                  sub: 'Kiểm tra hàng và thanh toán tiền mặt cho shipper'
                },
                {
                  id: 'BANK_TRANSFER' as const,
                  icon: 'card-outline' as const,
                  title: 'Chuyển khoản ngân hàng',
                  sub: 'Hiển thị thông tin chuyển khoản sau khi xác nhận đơn'
                }
              ]).map((m) => {
                const active = paymentMethod === m.id
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.payOption, active && styles.payOptionActive]}
                    activeOpacity={0.85}
                    onPress={() => setPaymentMethod(m.id)}
                  >
                    <View style={[styles.payIconBox, active && styles.payIconBoxActive]}>
                      <Ionicons
                        name={m.icon}
                        size={18}
                        color={active ? palette.brand : palette.muted}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.payTitle, active && styles.payTitleActive]}>{m.title}</Text>
                      <Text style={styles.paySub}>{m.sub}</Text>
                    </View>
                    <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                      {active ? <View style={styles.radioDot} /> : null}
                    </View>
                  </TouchableOpacity>
                )
              })}
            </View>
          </Card>

          {/* 4. Chi tiết thanh toán */}
          <Card style={styles.sectionCard}>
            <View style={styles.cardHeader}>
              <View style={styles.headerIconBox}>
                <Ionicons name="receipt" size={15} color={palette.brand} />
              </View>
              <Text style={styles.cardHeaderTitle}>Chi tiết thanh toán</Text>
            </View>

            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Tạm tính ({totalQty} sản phẩm)</Text>
              <Text style={styles.summaryValue}>{formatPrice(subtotal)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Phí vận chuyển</Text>
              <Text style={styles.summaryShipping}>Xác nhận theo cửa hàng</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.summaryRow}>
              <Text style={styles.totalLabel}>Tổng thanh toán</Text>
              <Text style={styles.totalValue}>{formatPrice(subtotal)}</Text>
            </View>
          </Card>
        </ScrollView>

        {/* Thanh đặt hàng cố định ở đáy */}
        <View style={[styles.footer, elevation.float]}>
          <View style={styles.footerLeft}>
            <Text style={styles.footerLabel}>Tổng thanh toán</Text>
            <Text style={styles.footerValue}>{formatPrice(subtotal)}</Text>
          </View>
          <View style={styles.footerBtnWrap}>
            <PrimaryButton
              label="Đặt hàng"
              variant="primary"
              icon="checkmark-circle"
              onPress={handleSubmit}
              loading={createOrder.isPending}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: palette.bg
  },
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md
  },
  sectionCard: {
    padding: spacing.lg
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border
  },
  headerIconBox: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: palette.brandSoft,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cardHeaderTitle: {
    ...type.h3,
    fontSize: 15
  },
  cardHeaderSub: {
    ...type.caption,
    color: palette.muted,
    marginTop: 1
  },
  twoColRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  colHalf: {
    flex: 1
  },
  multilineInput: {
    minHeight: 68,
    textAlignVertical: 'top',
    paddingTop: spacing.sm
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.sm
  },
  itemRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border
  },
  itemThumb: {
    width: 54,
    height: 54,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceAlt,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  itemThumbImg: {
    width: '100%',
    height: '100%'
  },
  itemThumbEmoji: {
    fontSize: 22
  },
  itemBody: {
    flex: 1,
    gap: 4
  },
  itemName: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink,
    lineHeight: 18
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  itemShop: {
    fontSize: 11,
    fontWeight: '600',
    color: palette.muted,
    maxWidth: '70%'
  },
  variantChip: {
    backgroundColor: palette.surfaceAlt,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6
  },
  variantText: {
    fontSize: 10,
    fontWeight: '700',
    color: palette.inkSoft
  },
  itemPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2
  },
  itemUnit: {
    fontSize: 12,
    fontWeight: '500',
    color: palette.muted
  },
  itemPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: palette.ink
  },
  payOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderColor: palette.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: palette.surface
  },
  payOptionActive: {
    borderColor: palette.brand,
    backgroundColor: palette.brandSoft
  },
  payIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: palette.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center'
  },
  payIconBoxActive: {
    backgroundColor: palette.surface
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center'
  },
  radioCircleActive: {
    borderColor: palette.brand
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.brand
  },
  payTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink
  },
  payTitleActive: {
    color: palette.brand
  },
  paySub: {
    ...type.caption,
    marginTop: 2,
    color: palette.muted
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.muted
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.ink
  },
  summaryShipping: {
    fontSize: 12,
    fontWeight: '600',
    color: palette.inkSoft
  },
  divider: {
    height: 1,
    backgroundColor: palette.border,
    marginVertical: spacing.sm
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink
  },
  totalValue: {
    fontSize: 17,
    fontWeight: '900',
    color: palette.brand
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: palette.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: palette.border
  },
  footerLeft: {
    flex: 1
  },
  footerLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: palette.muted
  },
  footerValue: {
    fontSize: 19,
    fontWeight: '900',
    color: palette.brand,
    marginTop: 1
  },
  footerBtnWrap: {
    minWidth: 148
  },
  successWrap: {
    flexGrow: 1,
    padding: spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md
  },
  successIconRing: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: palette.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs
  },
  successTitle: {
    ...type.h1,
    fontSize: 22,
    textAlign: 'center'
  },
  successSubtitle: {
    ...type.body,
    color: palette.muted,
    textAlign: 'center',
    paddingHorizontal: spacing.md
  },
  successCard: {
    width: '100%',
    padding: spacing.lg,
    gap: spacing.xs,
    marginTop: spacing.xs
  },
  bankBox: {
    width: '100%',
    padding: spacing.lg,
    backgroundColor: palette.infoSoft,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    gap: 4
  },
  bankHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4
  },
  bankTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: palette.info
  },
  bankLine: {
    fontSize: 12.5,
    fontWeight: '600',
    color: palette.inkSoft
  },
  redirectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: palette.brandSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill
  },
  redirectText: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.brand
  },
  successActions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs
  }
})
