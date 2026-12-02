import { useMemo, useState } from 'react'
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, router } from 'expo-router'
import { catalogService } from '../../services/catalogService'
import { cartService } from '../../services/cartService'
import { resolveImageUri } from '../../utils/image'
import { PriceText } from '../../components/PriceText'
import { ErrorView, LoadingView } from '../../components/StateViews'
import { Card, PrimaryButton } from '../../components/ui'
import { elevation, palette, radius, spacing, type } from '../../constants/theme'
import { useAuthStore } from '../../store/authStore'

// =============================================================================
// CHI TIẾT SẢN PHẨM (v3 — tối ưu cho màn hình iPhone 11 Pro Max & Android)
// - Ảnh studio resizeMode="contain" không bị cắt mép + hỗ trợ chọn nhiều ảnh gallery
// - Bố cục giá -> tên -> badge trạng thái -> cam kết -> shop -> mô tả
// - Thanh mua hàng đáy cân đối, đồng bộ chiều cao stepper & nút bấm
// =============================================================================
export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const token = useAuthStore((s) => s.token)
  const queryClient = useQueryClient()
  const [quantity, setQuantity] = useState(1)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [failedUris, setFailedUris] = useState<Record<string, boolean>>({})

  const product = useQuery({
    queryKey: ['product', id],
    queryFn: () => catalogService.getProductById(id as string),
    enabled: Boolean(id)
  })

  const addToCart = useMutation({
    mutationFn: () => cartService.addItem(id as string, quantity),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['cart'] })
      Alert.alert('Thành công', res.message, [
        { text: 'Ở lại trang', style: 'cancel' },
        { text: 'Xem giỏ hàng', onPress: () => router.push('/(tabs)/cart') }
      ])
    },
    onError: (err: Error) => Alert.alert('Không thể thêm vào giỏ', err.message)
  })

  const p = product.data

  const galleryImages = useMemo(() => {
    if (!p) return []
    const rawList = [p.imageEmoji, ...(p.gallery ?? [])]
    const seen = new Set<string>()
    const resolved: string[] = []
    for (const item of rawList) {
      const uri = resolveImageUri(item)
      if (uri && !seen.has(uri) && !failedUris[uri]) {
        seen.add(uri)
        resolved.push(uri)
      }
    }
    return resolved
  }, [p, failedUris])

  if (product.isLoading) return <LoadingView label="Đang tải chi tiết sản phẩm..." />
  if (product.isError || !p) {
    return (
      <SafeAreaView style={styles.safe}>
        <ErrorView message="Không tải được thông tin sản phẩm." onRetry={() => product.refetch()} />
      </SafeAreaView>
    )
  }

  const activeImage = galleryImages[selectedIdx] ?? galleryImages[0] ?? null
  const shopName = p.shopId && typeof p.shopId === 'object' ? p.shopId.name : undefined
  const shopId = p.shopId && typeof p.shopId === 'object' ? p.shopId._id : undefined
  const canBuy = p.status === 'active' && p.stock > 0
  const emojiFallback = p.imageEmoji && !resolveImageUri(p.imageEmoji) ? p.imageEmoji : ''

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Khu vực ảnh sản phẩm studio */}
        <View style={styles.galleryStage}>
          <View style={styles.imageWrap}>
            {activeImage ? (
              <Image
                source={{ uri: activeImage }}
                style={styles.image}
                resizeMode="contain"
                onError={() => setFailedUris((prev) => ({ ...prev, [activeImage]: true }))}
              />
            ) : (
              <View style={styles.emojiFallback}>
                {emojiFallback ? (
                  <Text style={styles.emoji}>{emojiFallback}</Text>
                ) : (
                  <Ionicons name="hardware-chip-outline" size={48} color={palette.faint} />
                )}
                <Text style={styles.fallbackText}>GearTech Certified Product</Text>
              </View>
            )}

            {galleryImages.length > 1 ? (
              <View style={styles.counterBadge}>
                <Text style={styles.counterText}>
                  {Math.min(selectedIdx + 1, galleryImages.length)}/{galleryImages.length}
                </Text>
              </View>
            ) : null}
          </View>

          {galleryImages.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbStrip}
            >
              {galleryImages.map((uri, idx) => {
                const isSelected = idx === selectedIdx
                return (
                  <TouchableOpacity
                    key={uri}
                    style={[styles.thumbBox, isSelected && styles.thumbBoxActive]}
                    activeOpacity={0.85}
                    onPress={() => setSelectedIdx(idx)}
                  >
                    <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" />
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          ) : null}
        </View>

        <View style={styles.body}>
          {/* Card chính: Giá -> Tên -> Meta chips */}
          <Card style={styles.mainCard}>
            <PriceText price={p.price} oldPrice={p.oldPrice} size="detail" />
            <Text style={styles.title}>{p.title}</Text>

            <View style={styles.metaChipsRow}>
              <View style={styles.chip}>
                <Ionicons name="star" size={13} color={palette.star} />
                <Text style={styles.chipText}>{Number(p.rating ?? 5).toFixed(1)}</Text>
              </View>

              <View style={[styles.chip, canBuy ? styles.chipSuccess : styles.chipDanger]}>
                <Ionicons
                  name={canBuy ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                  size={13}
                  color={canBuy ? palette.success : palette.danger}
                />
                <Text style={[styles.chipText, { color: canBuy ? palette.success : palette.danger }]}>
                  {p.stock > 0 ? `Còn ${p.stock} sp` : 'Hết hàng'}
                </Text>
              </View>

              {p.soldCount ? (
                <View style={styles.chip}>
                  <Ionicons name="flash-outline" size={13} color={palette.brand} />
                  <Text style={styles.chipText}>Đã bán {p.soldCount}</Text>
                </View>
              ) : null}

              {p.brand ? (
                <View style={styles.chip}>
                  <Ionicons name="pricetag-outline" size={12} color={palette.muted} />
                  <Text style={styles.chipText}>{p.brand}</Text>
                </View>
              ) : null}
            </View>
          </Card>

          {/* Cam kết dịch vụ */}
          <View style={[styles.perksRow, elevation.card]}>
            <View style={styles.perkItem}>
              <Ionicons name="shield-checkmark-outline" size={16} color={palette.brand} />
              <Text style={styles.perkText}>Chính hãng 100%</Text>
            </View>
            <View style={styles.perkDivider} />
            <View style={styles.perkItem}>
              <Ionicons name="sync-outline" size={16} color={palette.brand} />
              <Text style={styles.perkText}>Đổi trả 7 ngày</Text>
            </View>
            <View style={styles.perkDivider} />
            <View style={styles.perkItem}>
              <Ionicons name="ribbon-outline" size={16} color={palette.brand} />
              <Text style={styles.perkText}>Bảo hành uy tín</Text>
            </View>
          </View>

          {/* Card gian hàng */}
          {shopName ? (
            <TouchableOpacity
              style={[styles.shopCard, elevation.card]}
              activeOpacity={0.82}
              onPress={() => shopId && router.push(`/shops/${shopId}`)}
            >
              <View style={styles.shopAvatar}>
                <Ionicons name="storefront" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.shopName} numberOfLines={1}>{shopName}</Text>
                <Text style={styles.shopSub}>Đối tác GearTech được xác thực</Text>
              </View>
              <View style={styles.shopAction}>
                <Text style={styles.shopActionText}>Xem shop</Text>
                <Ionicons name="chevron-forward" size={13} color={palette.brand} />
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Mô tả & Thông số */}
          <Card style={styles.descCard}>
            <View style={styles.descHeader}>
              <View style={styles.descTitleRow}>
                <Ionicons name="document-text-outline" size={16} color={palette.brand} />
                <Text style={styles.sectionTitle}>Mô tả & Thông số</Text>
              </View>
              {p.sku ? (
                <View style={styles.skuBadge}>
                  <Text style={styles.skuText}>{p.sku}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.description}>
              {p.description?.trim() || 'Sản phẩm chính hãng phân phối tại GearTech.'}
            </Text>
          </Card>
        </View>
      </ScrollView>

      {/* Thanh đặt hàng nổi ở đáy màn hình */}
      {canBuy ? (
        <View style={[styles.buyBar, elevation.float]}>
          <View style={styles.qtyStepper}>
            <TouchableOpacity
              style={styles.qtyBtn}
              onPress={() => setQuantity(Math.max(1, quantity - 1))}
              hitSlop={8}
            >
              <Ionicons name="remove" size={16} color={palette.ink} />
            </TouchableOpacity>
            <Text style={styles.qtyText}>{quantity}</Text>
            <TouchableOpacity
              style={styles.qtyBtn}
              onPress={() => setQuantity(Math.min(p.stock, quantity + 1))}
              hitSlop={8}
            >
              <Ionicons name="add" size={16} color={palette.ink} />
            </TouchableOpacity>
          </View>

          {token ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label="Thêm vào giỏ"
                icon="cart-outline"
                onPress={() => addToCart.mutate()}
                loading={addToCart.isPending}
              />
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <PrimaryButton
                label="Đăng nhập để mua"
                icon="log-in-outline"
                variant="dark"
                onPress={() => router.push('/auth/login')}
              />
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.buyBar, elevation.float]}>
          <View style={styles.outBox}>
            <Ionicons name="ban-outline" size={16} color={palette.danger} />
            <Text style={styles.outText}>
              {p.stock <= 0 ? 'Sản phẩm tạm thời hết hàng' : 'Sản phẩm đang ngừng kinh doanh'}
            </Text>
          </View>
        </View>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: palette.surface
  },
  scroll: {
    backgroundColor: palette.bg,
    paddingBottom: spacing.xxl
  },
  galleryStage: {
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    paddingBottom: spacing.sm
  },
  imageWrap: {
    width: '100%',
    height: 290,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    position: 'relative'
  },
  image: {
    width: '100%',
    height: '100%'
  },
  counterBadge: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.sm,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill
  },
  counterText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700'
  },
  thumbStrip: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    gap: spacing.sm
  },
  thumbBox: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: palette.border,
    overflow: 'hidden',
    backgroundColor: palette.surfaceAlt
  },
  thumbBoxActive: {
    borderColor: palette.brand
  },
  thumbImg: {
    width: '100%',
    height: '100%'
  },
  emojiFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: palette.surfaceAlt,
    borderRadius: radius.md,
    width: '100%'
  },
  emoji: {
    fontSize: 54
  },
  fallbackText: {
    ...type.caption,
    color: palette.muted
  },
  body: {
    padding: spacing.lg,
    gap: spacing.lg
  },
  mainCard: {
    padding: spacing.xl,
    gap: spacing.md
  },
  title: {
    ...type.h2,
    fontSize: 19,
    lineHeight: 28,
    letterSpacing: 0.1,
    marginTop: 2
  },
  metaChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: 4
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill
  },
  chipSuccess: {
    backgroundColor: palette.successSoft
  },
  chipDanger: {
    backgroundColor: palette.dangerSoft
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkSoft
  },
  perksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm
  },
  perkItem: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 4
  },
  perkText: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkSoft,
    textAlign: 'center'
  },
  perkDivider: {
    width: 1,
    height: 28,
    backgroundColor: palette.border
  },
  shopCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    padding: spacing.lg
  },
  shopAvatar: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: palette.ink,
    alignItems: 'center',
    justifyContent: 'center'
  },
  shopName: {
    fontSize: 15,
    fontWeight: '800',
    color: palette.ink
  },
  shopSub: {
    ...type.caption,
    fontSize: 12,
    marginTop: 3
  },
  shopAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: palette.brandSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill
  },
  shopActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: palette.brand
  },
  descCard: {
    padding: spacing.xl,
    gap: spacing.md
  },
  descHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border
  },
  descTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  sectionTitle: {
    ...type.h3,
    fontSize: 16
  },
  skuBadge: {
    backgroundColor: palette.surfaceAlt,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6
  },
  skuText: {
    fontSize: 11,
    fontWeight: '700',
    color: palette.muted
  },
  description: {
    ...type.body,
    fontSize: 14.5,
    lineHeight: 24,
    color: palette.inkSoft
  },
  buyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: palette.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: palette.border
  },
  qtyStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 46,
    backgroundColor: palette.surfaceAlt,
    paddingHorizontal: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border
  },
  qtyBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center'
  },
  qtyText: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.ink,
    minWidth: 22,
    textAlign: 'center'
  },
  outBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.md
  },
  outText: {
    fontSize: 13,
    fontWeight: '800',
    color: palette.danger
  }
})
