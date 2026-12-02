import { useState } from 'react'
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { orderService } from '../../services/orderService'
import { resolveImageUri } from '../../utils/image'
import { ErrorView, LoadingView } from '../../components/StateViews'
import { Card, OrderStatusBadge } from '../../components/ui'
import { formatPrice, palette, radius, spacing, type } from '../../constants/theme'
import type { OrderItem } from '../../types/api'

const ORDER_STEPS = [
  { key: 'pending', label: 'Đặt hàng' },
  { key: 'confirmed', label: 'Xác nhận' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'completed', label: 'Hoàn thành' }
]

/** Chuyển đổi an toàn số tiền từ number, string hoặc Mongoose Decimal128 ({ $numberDecimal }) */
function parseMoney(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  if (typeof val === 'string') {
    const n = Number(val)
    return Number.isFinite(n) ? n : 0
  }
  if (val && typeof val === 'object') {
    const dec = (val as { $numberDecimal?: unknown }).$numberDecimal
    if (dec !== undefined) {
      const n = Number(dec)
      return Number.isFinite(n) ? n : 0
    }
    if (typeof (val as { toString?: () => string }).toString === 'function') {
      const str = (val as { toString: () => string }).toString()
      if (str !== '[object Object]') {
        const n = Number(str)
        return Number.isFinite(n) ? n : 0
      }
    }
  }
  return 0
}

// =============================================================================
// CHI TIẾT ĐƠN HÀNG (v3 — thoáng, dễ đọc, chuẩn hóa giá Decimal128)
// =============================================================================
export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({})

  const order = useQuery({
    queryKey: ['order', id],
    queryFn: () => orderService.getOrderById(id as string),
    enabled: Boolean(id)
  })

  if (order.isLoading) return <LoadingView label="Đang tải chi tiết đơn hàng..." />
  if (order.isError || !order.data) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ErrorView
          message="Không tìm thấy đơn hàng hoặc đơn không thuộc tài khoản của bạn."
          onRetry={() => order.refetch()}
        />
      </SafeAreaView>
    )
  }

  const o = order.data
  const status = o.orderStatus ?? o.order_status ?? 'pending'
  const isCancelled = status === 'cancelled'
  const items: OrderItem[] = o.detailedItems?.length ? o.detailedItems : o.items ?? []

  const itemsSum = items.reduce((sum, it) => {
    const qty = Number(it.quantity ?? it.qty ?? 1)
    const unit = parseMoney(it.unitPrice ?? it.price ?? it.unit_price)
    const line = parseMoney(it.subtotalAmount ?? it.subtotal) || unit * qty
    return sum + line
  }, 0)

  const subtotal = parseMoney(o.totalAmount ?? (o as any).total_amount) || itemsSum
  const shippingFee = parseMoney(o.shippingFee ?? (o as any).shipping_fee)
  const discount = parseMoney((o as any).discountAmount ?? (o as any).discount_amount)
  const total = parseMoney(o.finalAmount ?? o.final_amount) || Math.max(0, subtotal + shippingFee - discount)

  const createdRaw = o.createdAt ?? o.created_at
  const currentStepIdx = ORDER_STEPS.findIndex((s) => s.key === status)
  const activeStep = currentStepIdx === -1 ? 0 : currentStepIdx

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* 1. Trạng thái & Tiến trình đơn hàng */}
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.codeLabel}>Mã đơn hàng</Text>
              <Text style={styles.code}>#{o._id.slice(-8).toUpperCase()}</Text>
            </View>
            <OrderStatusBadge status={status} />
          </View>

          {createdRaw ? (
            <Text style={styles.date}>
              Đặt lúc {new Date(createdRaw).toLocaleString('vi-VN')}
            </Text>
          ) : null}

          {(o.trackingCode || o.tracking_code) ? (
            <View style={styles.ghnTag}>
              <Ionicons name="cube-outline" size={14} color={palette.brand} />
              <Text style={styles.ghnCarrier}>GHN Express:</Text>
              <Text style={styles.ghnTrackingCode}>#{o.trackingCode || o.tracking_code}</Text>
            </View>
          ) : null}

          {isCancelled ? (
            <View style={styles.cancelledBox}>
              <Ionicons name="close-circle" size={18} color={palette.danger} />
              <Text style={styles.cancelledText}>Đơn hàng này đã bị hủy</Text>
            </View>
          ) : (
            <View style={styles.timeline}>
              {ORDER_STEPS.map((step, idx) => {
                const isPassed = idx <= activeStep
                const isCurrent = idx === activeStep
                return (
                  <View key={step.key} style={styles.timelineStep}>
                    <View style={styles.stepIndicatorRow}>
                      <View
                        style={[
                          styles.stepLine,
                          idx === 0 && { backgroundColor: 'transparent' },
                          idx > 0 && idx <= activeStep && styles.stepLinePassed
                        ]}
                      />
                      <View
                        style={[
                          styles.stepDot,
                          isPassed && styles.stepDotPassed,
                          isCurrent && styles.stepDotCurrent
                        ]}
                      >
                        {isPassed ? <Ionicons name="checkmark" size={11} color="#fff" /> : null}
                      </View>
                      <View
                        style={[
                          styles.stepLine,
                          idx === ORDER_STEPS.length - 1 && { backgroundColor: 'transparent' },
                          idx < activeStep && styles.stepLinePassed
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.stepLabel,
                        isPassed && styles.stepLabelPassed,
                        isCurrent && styles.stepLabelCurrent
                      ]}
                    >
                      {step.label}
                    </Text>
                  </View>
                )
              })}
            </View>
          )}
        </Card>

        {/* 2. Danh sách sản phẩm trong đơn */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.headerIconBox}>
              <Ionicons name="bag-check" size={15} color={palette.brand} />
            </View>
            <Text style={styles.sectionTitle}>Sản phẩm trong đơn ({items.length})</Text>
          </View>

          {items.map((it, idx) => {
            const name =
              it.product_name ??
              it.title ??
              (typeof it.product_id === 'object' ? it.product_id?.title : undefined) ??
              (typeof it.productId === 'object' ? it.productId?.title : undefined) ??
              'Linh kiện phần cứng'
            const qty = Number(it.quantity ?? it.qty ?? 1)
            const unitPrice = parseMoney(it.unitPrice ?? it.price ?? it.unit_price)
            const lineTotal = parseMoney(it.subtotalAmount ?? it.subtotal) || unitPrice * qty

            const rawImg =
              (typeof it.product_id === 'object' ? it.product_id?.imageEmoji || it.product_id?.gallery?.[0] : undefined) ??
              (typeof it.productId === 'object' ? it.productId?.imageEmoji || it.productId?.gallery?.[0] : undefined) ??
              it.imageEmoji
            const imgUri = resolveImageUri(rawImg)
            const showImg = Boolean(imgUri && !failedImages[idx])
            const isLast = idx === items.length - 1

            return (
              <View key={idx} style={[styles.itemRow, !isLast && styles.itemRowBorder]}>
                <View style={styles.itemThumb}>
                  {showImg ? (
                    <Image
                      source={{ uri: imgUri! }}
                      style={styles.itemThumbImg}
                      resizeMode="cover"
                      onError={() => setFailedImages((prev) => ({ ...prev, [idx]: true }))}
                    />
                  ) : rawImg && !imgUri ? (
                    <Text style={{ fontSize: 22 }}>{rawImg}</Text>
                  ) : (
                    <Ionicons name="cube-outline" size={20} color={palette.faint} />
                  )}
                </View>

                <View style={styles.itemBody}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {name}
                  </Text>
                  <View style={styles.itemPriceRow}>
                    <Text style={styles.itemMeta}>
                      {formatPrice(unitPrice)} × {qty}
                    </Text>
                    <Text style={styles.itemTotal}>{formatPrice(lineTotal)}</Text>
                  </View>
                </View>
              </View>
            )
          })}
        </Card>

        {/* 3. Địa chỉ nhận hàng */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.headerIconBox}>
              <Ionicons name="location" size={15} color={palette.brand} />
            </View>
            <Text style={styles.sectionTitle}>Thông tin nhận hàng</Text>
          </View>

          {o.shippingAddress?.receiverName || (o as any).receiver_name ? (
            <Text style={styles.receiver}>
              {o.shippingAddress?.receiverName ?? (o as any).receiver_name}
              {o.shippingAddress?.receiverPhone || (o as any).phone
                ? `  •  ${o.shippingAddress?.receiverPhone ?? (o as any).phone}`
                : ''}
            </Text>
          ) : null}
          <Text style={styles.address}>
            {o.shipping_address ?? o.shippingAddress?.detailAddress ?? '—'}
          </Text>
          {o.note ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteText}>Ghi chú: {o.note}</Text>
            </View>
          ) : null}
        </Card>

        {/* 4. Thanh toán & Tổng kết */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.headerIconBox}>
              <Ionicons name="receipt" size={15} color={palette.brand} />
            </View>
            <Text style={styles.sectionTitle}>Chi tiết thanh toán</Text>
          </View>

          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Hình thức</Text>
            <Text style={styles.sumValue}>
              {(o.paymentMethod ?? o.payment_method ?? 'COD').toUpperCase() === 'COD'
                ? 'Thanh toán khi nhận (COD)'
                : 'Chuyển khoản ngân hàng'}
            </Text>
          </View>

          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Trạng thái thanh toán</Text>
            <Text
              style={[
                styles.sumValue,
                {
                  color:
                    (o.paymentStatus ?? o.payment_status ?? 'pending') === 'paid'
                      ? palette.success
                      : palette.warning
                }
              ]}
            >
              {(o.paymentStatus ?? o.payment_status ?? 'pending') === 'paid'
                ? 'Đã thanh toán'
                : 'Chờ thanh toán'}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>Tạm tính tiền hàng</Text>
            <Text style={styles.sumValue}>{formatPrice(subtotal)}</Text>
          </View>

          {shippingFee > 0 ? (
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Phí vận chuyển</Text>
              <Text style={styles.sumValue}>{formatPrice(shippingFee)}</Text>
            </View>
          ) : null}

          {discount > 0 ? (
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Giảm giá</Text>
              <Text style={[styles.sumValue, { color: palette.success }]}>-{formatPrice(discount)}</Text>
            </View>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.sumRow}>
            <Text style={styles.sumLabelBold}>Tổng thanh toán</Text>
            <Text style={styles.sumTotal}>{formatPrice(total)}</Text>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: palette.bg
  },
  scroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg
  },
  card: {
    padding: spacing.xl,
    gap: spacing.sm
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  codeLabel: {
    ...type.caption,
    fontSize: 12,
    color: palette.muted
  },
  code: {
    fontSize: 18,
    fontWeight: '900',
    color: palette.ink,
    letterSpacing: 0.5,
    marginTop: 2
  },
  date: {
    ...type.caption,
    fontSize: 12.5,
    color: palette.muted
  },
  ghnTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: palette.brandSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.sm,
    marginTop: 4,
    alignSelf: 'flex-start'
  },
  ghnCarrier: {
    fontSize: 12,
    fontWeight: '800',
    color: palette.brand
  },
  ghnTrackingCode: {
    fontSize: 12,
    fontWeight: '900',
    color: palette.brand,
    letterSpacing: 0.5
  },
  cancelledBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.dangerSoft,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.sm
  },
  cancelledText: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.danger
  },
  timeline: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingTop: spacing.xs
  },
  timelineStep: {
    flex: 1,
    alignItems: 'center'
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%'
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepDotPassed: {
    backgroundColor: palette.brand
  },
  stepDotCurrent: {
    borderWidth: 3,
    borderColor: palette.brandSoft,
    backgroundColor: palette.brand
  },
  stepLine: {
    flex: 1,
    height: 2.5,
    backgroundColor: palette.border
  },
  stepLinePassed: {
    backgroundColor: palette.brand
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: palette.faint,
    marginTop: 8,
    textAlign: 'center'
  },
  stepLabelPassed: {
    color: palette.inkSoft,
    fontWeight: '700'
  },
  stepLabelCurrent: {
    color: palette.brand,
    fontWeight: '800'
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
    marginBottom: spacing.xs
  },
  headerIconBox: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: palette.brandSoft,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sectionTitle: {
    ...type.h3,
    fontSize: 15.5
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md
  },
  itemRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border
  },
  itemThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    overflow: 'hidden'
  },
  itemThumbImg: {
    width: '100%',
    height: '100%'
  },
  itemBody: {
    flex: 1,
    gap: 6
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink,
    lineHeight: 20
  },
  itemPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  itemMeta: {
    fontSize: 12.5,
    fontWeight: '500',
    color: palette.muted
  },
  itemTotal: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink
  },
  receiver: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.ink
  },
  address: {
    ...type.body,
    fontSize: 13.5,
    lineHeight: 21,
    color: palette.inkSoft
  },
  noteBox: {
    backgroundColor: palette.surfaceAlt,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginTop: 2
  },
  noteText: {
    fontSize: 12.5,
    color: palette.inkSoft,
    fontStyle: 'italic'
  },
  divider: {
    height: 1,
    backgroundColor: palette.border,
    marginVertical: spacing.xs
  },
  sumRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    gap: spacing.md
  },
  sumLabel: {
    fontSize: 13.5,
    fontWeight: '500',
    color: palette.muted
  },
  sumValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: palette.ink
  },
  sumLabelBold: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink
  },
  sumTotal: {
    fontSize: 19,
    fontWeight: '900',
    color: palette.brand
  }
})
