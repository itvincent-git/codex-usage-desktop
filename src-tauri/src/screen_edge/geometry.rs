use objc2_foundation::{NSPoint, NSRect, NSSize};
use serde::{Deserialize, Serialize};

const CAPSULE_LENGTH: f64 = 60.0;
const CAPSULE_DEPTH: f64 = 20.0;
const EXPANDED_DEPTH: f64 = 28.0;
const CARD_WIDTH: f64 = 304.0;
const GAP: f64 = 6.0;
const HOVER_MARGIN: f64 = 10.0;
const CORNER_HYSTERESIS: f64 = 10.0;
pub(super) const CARD_RADIUS: f64 = 14.0;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Edge {
    Left,
    #[default]
    Right,
    Top,
    Bottom,
}

impl Edge {
    pub(super) fn vertical(self) -> bool {
        matches!(self, Self::Left | Self::Right)
    }
}

pub(super) fn rect(x: f64, y: f64, width: f64, height: f64) -> NSRect {
    NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
}

pub(super) fn right(rect: NSRect) -> f64 {
    rect.origin.x + rect.size.width
}

pub(super) fn top(rect: NSRect) -> f64 {
    rect.origin.y + rect.size.height
}

pub(super) fn center(rect: NSRect) -> NSPoint {
    NSPoint::new(
        rect.origin.x + rect.size.width / 2.0,
        rect.origin.y + rect.size.height / 2.0,
    )
}

pub(super) fn inset(rectangle: NSRect, amount: f64) -> NSRect {
    rect(
        rectangle.origin.x + amount,
        rectangle.origin.y + amount,
        rectangle.size.width - 2.0 * amount,
        rectangle.size.height - 2.0 * amount,
    )
}

pub(super) fn contains(rect: NSRect, point: NSPoint) -> bool {
    point.x >= rect.origin.x
        && point.x <= right(rect)
        && point.y >= rect.origin.y
        && point.y <= top(rect)
}

pub(super) fn contains_rounded(rect: NSRect, radius: f64, point: NSPoint) -> bool {
    if !contains(rect, point) {
        return false;
    }
    let radius = radius
        .min(rect.size.width / 2.0)
        .min(rect.size.height / 2.0);
    let x = point.x - point.x.clamp(rect.origin.x + radius, right(rect) - radius);
    let y = point.y - point.y.clamp(rect.origin.y + radius, top(rect) - radius);
    x * x + y * y <= radius * radius
}

fn centered_in(center: f64, length: f64, min: f64, max: f64) -> f64 {
    (center - length / 2.0)
        .round()
        .clamp(min, (max - length).max(min))
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Layout {
    pub(super) edge: Edge,
    pub(super) capsule: NSRect,
    pub(super) card: Option<NSRect>,
    pub(super) frame: NSRect,
    bridge: Option<NSRect>,
    cutout: Option<NSRect>,
}

impl Layout {
    pub(super) fn new(
        screen: NSRect,
        cutout: Option<NSRect>,
        edge: Edge,
        ratio: f64,
        card_height: Option<f64>,
    ) -> Self {
        let NSRect { origin, size } = screen;
        let (width, height) = if edge.vertical() {
            (CAPSULE_DEPTH, CAPSULE_LENGTH)
        } else {
            (CAPSULE_LENGTH, CAPSULE_DEPTH)
        };
        let width = width.min(size.width);
        let height = height.min(size.height);
        let mut x = centered_in(
            origin.x + ratio * size.width,
            width,
            origin.x,
            right(screen),
        );
        if edge == Edge::Top {
            if let Some(cutout) = cutout {
                if x < right(cutout) + GAP && x + width > cutout.origin.x - GAP {
                    let left = cutout.origin.x - GAP - width;
                    let right_side = right(cutout) + GAP;
                    x = match (left >= origin.x, right_side + width <= right(screen)) {
                        (true, true) if (left - x).abs() <= (right_side - x).abs() => left,
                        (_, true) => right_side,
                        (true, false) => left,
                        (false, false) => x,
                    };
                }
            }
        }
        let y = centered_in(
            origin.y + ratio * size.height,
            height,
            origin.y,
            top(screen),
        );
        let capsule = match edge {
            Edge::Left => rect(origin.x, y, width, height),
            Edge::Right => rect(right(screen) - width, y, width, height),
            Edge::Top => rect(x, top(screen) - height, width, height),
            Edge::Bottom => rect(x, origin.y, width, height),
        };
        let Some(card_height) = card_height else {
            return Self {
                edge,
                capsule,
                card: None,
                frame: capsule,
                bridge: None,
                cutout,
            };
        };
        let depth = if edge == Edge::Top {
            cutout.map_or(EXPANDED_DEPTH, |cutout| {
                EXPANDED_DEPTH.max(cutout.size.height)
            })
        } else {
            EXPANDED_DEPTH
        };
        let width = CARD_WIDTH.min(size.width - if edge.vertical() { depth + GAP } else { 0.0 });
        let height = card_height.min(size.height - if edge.vertical() { 0.0 } else { depth + GAP });
        if width <= 0.0 || height <= 0.0 {
            return Self {
                edge,
                capsule,
                card: None,
                frame: capsule,
                bridge: None,
                cutout,
            };
        }
        let anchor = center(capsule);
        let x = centered_in(anchor.x, width, origin.x, right(screen));
        let y = centered_in(anchor.y, height, origin.y, top(screen));
        let card = match edge {
            Edge::Left => rect(origin.x + depth + GAP, y, width, height),
            Edge::Right => rect(right(screen) - depth - GAP - width, y, width, height),
            Edge::Top => rect(x, top(screen) - depth - GAP - height, width, height),
            Edge::Bottom => rect(x, origin.y + depth + GAP, width, height),
        };
        let bridge = match edge {
            Edge::Left => rect(
                right(capsule),
                capsule.origin.y,
                card.origin.x - right(capsule),
                capsule.size.height,
            ),
            Edge::Right => rect(
                right(card),
                capsule.origin.y,
                capsule.origin.x - right(card),
                capsule.size.height,
            ),
            Edge::Top => rect(
                capsule.origin.x,
                top(card),
                capsule.size.width,
                depth - capsule.size.height + GAP,
            ),
            Edge::Bottom => rect(
                capsule.origin.x,
                top(capsule),
                capsule.size.width,
                card.origin.y - top(capsule),
            ),
        };
        let x = capsule.origin.x.min(card.origin.x);
        let y = capsule.origin.y.min(card.origin.y);
        let frame = rect(
            x,
            y,
            right(capsule).max(right(card)) - x,
            top(capsule).max(top(card)) - y,
        );
        Self {
            edge,
            capsule,
            card: Some(card),
            frame,
            bridge: Some(bridge),
            cutout,
        }
    }

    pub(super) fn collapsed(self) -> Self {
        Self {
            frame: self.capsule,
            card: None,
            bridge: None,
            ..self
        }
    }

    pub(super) fn animated_capsule(self, amount: f64) -> NSRect {
        let mut capsule = self.capsule;
        if amount == 0.0 {
            return capsule;
        }
        let extra_length = 40.0 * amount;
        let extra_depth = (EXPANDED_DEPTH - CAPSULE_DEPTH) * amount;
        let mid = center(capsule);
        if self.edge.vertical() {
            capsule.size.height = (capsule.size.height + extra_length).min(self.frame.size.height);
            capsule.origin.y = (mid.y - capsule.size.height / 2.0).clamp(
                self.frame.origin.y,
                (top(self.frame) - capsule.size.height).max(self.frame.origin.y),
            );
            capsule.size.width = (capsule.size.width + extra_depth).min(self.frame.size.width);
            if self.edge == Edge::Right {
                capsule.origin.x = right(self.capsule) - capsule.size.width;
            }
        } else {
            let mut min = self.frame.origin.x;
            let mut max = right(self.frame);
            if let Some(cutout) = self.cutout.filter(|_| self.edge == Edge::Top) {
                if right(self.capsule) <= cutout.origin.x - GAP {
                    max = max.min(cutout.origin.x - GAP);
                } else if self.capsule.origin.x >= right(cutout) + GAP {
                    min = min.max(right(cutout) + GAP);
                }
            }
            capsule.size.width = (capsule.size.width + extra_length).min(max - min);
            capsule.origin.x =
                (mid.x - capsule.size.width / 2.0).clamp(min, (max - capsule.size.width).max(min));
            capsule.size.height = (capsule.size.height + extra_depth).min(self.frame.size.height);
            if self.edge == Edge::Top {
                capsule.origin.y = top(self.capsule) - capsule.size.height;
            }
        }
        capsule
    }

    pub(super) fn card_toward_edge(self, card: NSRect, distance: f64) -> NSRect {
        let mut card = card;
        match self.edge {
            Edge::Left => card.origin.x -= distance.min(card.origin.x - self.frame.origin.x),
            Edge::Right => card.origin.x += distance.min(right(self.frame) - right(card)),
            Edge::Top => card.origin.y += distance.min(top(self.frame) - top(card)),
            Edge::Bottom => card.origin.y -= distance.min(card.origin.y - self.frame.origin.y),
        }
        card
    }

    pub(super) fn near_capsule(self, point: NSPoint) -> bool {
        contains(inset(self.capsule, -HOVER_MARGIN), point)
    }

    pub(super) fn keeps_open(self, point: NSPoint) -> bool {
        self.near_capsule(point)
            || self.card.is_some_and(|card| contains(card, point))
            || self.bridge.is_some_and(|bridge| contains(bridge, point))
    }
}

pub(super) fn project(screen: NSRect, point: NSPoint, current: Edge) -> (Edge, f64) {
    let x = point.x.clamp(screen.origin.x, right(screen));
    let y = point.y.clamp(screen.origin.y, top(screen));
    let distance = |edge| match edge {
        Edge::Left => x - screen.origin.x,
        Edge::Right => right(screen) - x,
        Edge::Top => top(screen) - y,
        Edge::Bottom => y - screen.origin.y,
    };
    let mut edge = current;
    for candidate in [Edge::Left, Edge::Right, Edge::Top, Edge::Bottom] {
        let threshold = if edge == current {
            CORNER_HYSTERESIS
        } else {
            0.0
        };
        if distance(candidate) + threshold < distance(edge) {
            edge = candidate;
        }
    }
    let ratio = if edge.vertical() {
        (y - screen.origin.y) / screen.size.height
    } else {
        (x - screen.origin.x) / screen.size.width
    };
    (edge, ratio)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn places_four_edges_using_the_full_screen_and_opens_inward() {
        let screen = rect(-1400.0, -200.0, 1400.0, 900.0);
        for (edge, expected) in [
            (Edge::Left, rect(-1400.0, 220.0, 20.0, 60.0)),
            (Edge::Right, rect(-20.0, 220.0, 20.0, 60.0)),
            (Edge::Top, rect(-730.0, 680.0, 60.0, 20.0)),
            (Edge::Bottom, rect(-730.0, -200.0, 60.0, 20.0)),
        ] {
            let layout = Layout::new(screen, None, edge, 0.5, Some(120.0));
            assert_eq!(layout.capsule, expected);
            let card = layout.card.unwrap();
            assert!(contains(screen, card.origin));
            assert!(contains(screen, NSPoint::new(right(card), top(card))));
            let bridge = center(layout.bridge.unwrap());
            assert!(layout.keeps_open(bridge));
            assert!(!contains_rounded(card, CARD_RADIUS, bridge));
            assert!(!contains_rounded(card, CARD_RADIUS, card.origin));
            assert!(contains_rounded(card, CARD_RADIUS, center(card)));

            let stretched = layout.animated_capsule(1.0);
            assert_eq!(
                stretched.size.width,
                if edge.vertical() { 28.0 } else { 100.0 }
            );
            assert_eq!(
                stretched.size.height,
                if edge.vertical() { 100.0 } else { 28.0 }
            );
            let shifted_card = layout.card_toward_edge(card, 24.0);
            let (depth_before, depth_after, distance) = match edge {
                Edge::Left => (
                    expected.origin.x,
                    stretched.origin.x,
                    card.origin.x - shifted_card.origin.x,
                ),
                Edge::Right => (
                    right(expected),
                    right(stretched),
                    shifted_card.origin.x - card.origin.x,
                ),
                Edge::Top => (
                    top(expected),
                    top(stretched),
                    shifted_card.origin.y - card.origin.y,
                ),
                Edge::Bottom => (
                    expected.origin.y,
                    stretched.origin.y,
                    card.origin.y - shifted_card.origin.y,
                ),
            };
            assert_eq!(depth_before, depth_after);
            assert_eq!(distance, 24.0);
            assert!(contains(layout.frame, shifted_card.origin));
            assert!(contains(
                layout.frame,
                NSPoint::new(right(shifted_card), top(shifted_card))
            ));
            assert_eq!(layout.collapsed().frame, expected);
        }
    }

    #[test]
    fn top_edge_avoids_the_camera_cutout() {
        let screen = rect(0.0, 0.0, 1400.0, 900.0);
        let cutout = rect(620.0, 868.0, 160.0, 32.0);
        let layout = Layout::new(screen, Some(cutout), Edge::Top, 0.5, Some(120.0));
        assert_eq!(right(layout.capsule), 614.0);
        assert_eq!(top(layout.capsule), 900.0);
        assert_eq!(right(layout.animated_capsule(1.05)), 614.0);
        assert!(top(layout.card.unwrap()) < cutout.origin.y);
    }

    #[test]
    fn drag_rounds_a_corner_and_preserves_the_edge_at_the_corner() {
        let screen = rect(-1000.0, -700.0, 1000.0, 700.0);
        assert_eq!(
            project(screen, NSPoint::new(0.0, 0.0), Edge::Right),
            (Edge::Right, 1.0)
        );
        assert_eq!(
            project(screen, NSPoint::new(-400.0, 0.0), Edge::Right),
            (Edge::Top, 0.6)
        );
        assert_eq!(
            project(screen, NSPoint::new(-1000.0, -350.0), Edge::Top),
            (Edge::Left, 0.5)
        );
        let layout = Layout::new(screen, None, Edge::Left, 1.0, None);
        assert_eq!(top(layout.capsule), 0.0);
    }
}
