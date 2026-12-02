#[cfg(target_os = "macos")]
pub(super) use objc2_foundation::{NSPoint as Point, NSRect as Rect, NSSize as Size};

#[cfg(windows)]
pub(super) use windows_geometry::{Point, Rect, Size};

#[cfg(windows)]
mod windows_geometry {
    #[derive(Clone, Copy, Debug, PartialEq)]
    pub struct Point {
        pub x: f64,
        pub y: f64,
    }

    impl Point {
        pub fn new(x: f64, y: f64) -> Self {
            Self { x, y }
        }
    }

    #[derive(Clone, Copy, Debug, PartialEq)]
    pub struct Size {
        pub width: f64,
        pub height: f64,
    }

    impl Size {
        pub fn new(width: f64, height: f64) -> Self {
            Self { width, height }
        }
    }

    #[derive(Clone, Copy, Debug, PartialEq)]
    pub struct Rect {
        pub origin: Point,
        pub size: Size,
    }

    impl Rect {
        pub fn new(origin: Point, size: Size) -> Self {
            Self { origin, size }
        }
    }
}
use serde::{Deserialize, Serialize};

const CAPSULE_LENGTH: f64 = 60.0;
const CAPSULE_DEPTH: f64 = 20.0;
const CARD_INSET: f64 = 16.0;
const SPRING_ROOM: f64 = 18.0;
const CARD_WIDTH: f64 = 304.0;
const GAP: f64 = 6.0;
const HOVER_MARGIN: f64 = 10.0;
const CORNER_HYSTERESIS: f64 = 10.0;
pub(super) const FLARE: f64 = 14.0;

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

pub(super) fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
    Rect::new(Point::new(x, y), Size::new(width, height))
}

pub(super) fn right(rect: Rect) -> f64 {
    rect.origin.x + rect.size.width
}

pub(super) fn top(rect: Rect) -> f64 {
    rect.origin.y + rect.size.height
}

pub(super) fn center(rect: Rect) -> Point {
    Point::new(
        rect.origin.x + rect.size.width / 2.0,
        rect.origin.y + rect.size.height / 2.0,
    )
}

pub(super) fn inset(rectangle: Rect, amount: f64) -> Rect {
    rect(
        rectangle.origin.x + amount,
        rectangle.origin.y + amount,
        rectangle.size.width - 2.0 * amount,
        rectangle.size.height - 2.0 * amount,
    )
}

pub(super) fn contains(rect: Rect, point: Point) -> bool {
    point.x >= rect.origin.x
        && point.x <= right(rect)
        && point.y >= rect.origin.y
        && point.y <= top(rect)
}

fn centered_in(center: f64, length: f64, min: f64, max: f64) -> f64 {
    (center - length / 2.0)
        .round()
        .clamp(min, (max - length).max(min))
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Layout {
    pub(super) edge: Edge,
    pub(super) capsule: Rect,
    pub(super) card: Option<Rect>,
    pub(super) frame: Rect,
}

impl Layout {
    pub(super) fn new(
        screen: Rect,
        cutout: Option<Rect>,
        edge: Edge,
        ratio: f64,
        card_height: Option<f64>,
    ) -> Self {
        let Rect { origin, size } = screen;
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
        let mut layout = Self {
            edge,
            capsule,
            card: None,
            frame: capsule,
        };
        let Some(card_height) = card_height else {
            return layout;
        };
        let mut bounds = screen;
        if let Some(cutout) = cutout.filter(|_| edge == Edge::Top) {
            if right(capsule) <= cutout.origin.x - GAP {
                bounds.size.width = cutout.origin.x - GAP - origin.x;
            } else if capsule.origin.x >= right(cutout) + GAP {
                bounds.origin.x = right(cutout) + GAP;
                bounds.size.width = right(screen) - bounds.origin.x;
            }
        }
        let (x_inset, y_inset) = if edge.vertical() {
            (0.0, FLARE)
        } else {
            (FLARE, 0.0)
        };
        let width = CARD_WIDTH.min(
            bounds.size.width - 2.0 * x_inset - if edge.vertical() { CARD_INSET } else { 0.0 },
        );
        let height = card_height.min(
            bounds.size.height - 2.0 * y_inset - if edge.vertical() { 0.0 } else { CARD_INSET },
        );
        if width <= 0.0 || height <= 0.0 {
            return layout;
        }
        let anchor = center(capsule);
        let x = centered_in(
            anchor.x,
            width,
            bounds.origin.x + x_inset,
            right(bounds) - x_inset,
        );
        let y = centered_in(
            anchor.y,
            height,
            bounds.origin.y + y_inset,
            top(bounds) - y_inset,
        );
        let card = match edge {
            Edge::Left => rect(origin.x + CARD_INSET, y, width, height),
            Edge::Right => rect(right(screen) - CARD_INSET - width, y, width, height),
            Edge::Top => rect(x, top(screen) - CARD_INSET - height, width, height),
            Edge::Bottom => rect(x, origin.y + CARD_INSET, width, height),
        };
        layout.card = Some(card);
        let outline = outline_target(capsule, card, edge);
        let x = (outline.origin.x.min(capsule.origin.x) - SPRING_ROOM).max(bounds.origin.x);
        let y = (outline.origin.y.min(capsule.origin.y) - SPRING_ROOM).max(bounds.origin.y);
        let max_x = (right(outline).max(right(capsule)) + SPRING_ROOM).min(right(bounds));
        let max_y = (top(outline).max(top(capsule)) + SPRING_ROOM).min(top(bounds));
        layout.frame = rect(x, y, max_x - x, max_y - y);
        layout
    }

    #[cfg(any(target_os = "macos", test))]
    pub(super) fn collapsed(self) -> Self {
        Self {
            frame: self.capsule,
            card: None,
            ..self
        }
    }

    #[cfg(any(target_os = "macos", test))]
    pub(super) fn animated_outline(self, amount: f64) -> Rect {
        let Some(card) = self.card else {
            return self.capsule;
        };
        let target = outline_target(self.capsule, card, self.edge);
        let lerp = |a: f64, b: f64| a + (b - a) * amount;
        let x = lerp(self.capsule.origin.x, target.origin.x).max(self.frame.origin.x);
        let y = lerp(self.capsule.origin.y, target.origin.y).max(self.frame.origin.y);
        let max_x = lerp(right(self.capsule), right(target)).min(right(self.frame));
        let max_y = lerp(top(self.capsule), top(target)).min(top(self.frame));
        rect(x, y, max_x - x, max_y - y)
    }

    #[cfg(target_os = "macos")]
    pub(super) fn card_toward_edge(self, card: Rect, distance: f64) -> Rect {
        let mut card = card;
        match self.edge {
            Edge::Left => card.origin.x -= distance.min(card.origin.x - self.frame.origin.x),
            Edge::Right => card.origin.x += distance.min(right(self.frame) - right(card)),
            Edge::Top => card.origin.y += distance.min(top(self.frame) - top(card)),
            Edge::Bottom => card.origin.y -= distance.min(card.origin.y - self.frame.origin.y),
        }
        card
    }

    pub(super) fn near_capsule(self, point: Point) -> bool {
        contains(inset(self.capsule, -HOVER_MARGIN), point)
    }
}

fn outline_target(capsule: Rect, card: Rect, edge: Edge) -> Rect {
    match edge {
        Edge::Left => rect(
            capsule.origin.x,
            card.origin.y - FLARE,
            right(card) - capsule.origin.x,
            card.size.height + 2.0 * FLARE,
        ),
        Edge::Right => rect(
            card.origin.x,
            card.origin.y - FLARE,
            right(capsule) - card.origin.x,
            card.size.height + 2.0 * FLARE,
        ),
        Edge::Top => rect(
            card.origin.x - FLARE,
            card.origin.y,
            card.size.width + 2.0 * FLARE,
            top(capsule) - card.origin.y,
        ),
        Edge::Bottom => rect(
            card.origin.x - FLARE,
            capsule.origin.y,
            card.size.width + 2.0 * FLARE,
            top(card) - capsule.origin.y,
        ),
    }
}

pub(super) fn project(screen: Rect, point: Point, current: Edge) -> (Edge, f64) {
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
            assert!(contains(screen, Point::new(right(card), top(card))));
            assert_eq!(layout.animated_outline(0.0), expected);
            for amount in [0.25, 0.5, 1.0, 1.04] {
                let outline = layout.animated_outline(amount);
                assert!(outline.size.width > expected.size.width);
                assert!(outline.size.height > expected.size.height);
                assert!(contains(layout.frame, outline.origin));
                assert!(contains(
                    layout.frame,
                    Point::new(right(outline), top(outline))
                ));
                match edge {
                    Edge::Left => assert_eq!(outline.origin.x, expected.origin.x),
                    Edge::Right => assert_eq!(right(outline), right(expected)),
                    Edge::Top => assert_eq!(top(outline), top(expected)),
                    Edge::Bottom => assert_eq!(outline.origin.y, expected.origin.y),
                }
            }
            assert!(contains(layout.animated_outline(1.0), center(card)));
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
        assert_eq!(right(layout.animated_outline(1.05)), 614.0);
        assert_eq!(layout.card.unwrap().size.width, CARD_WIDTH);
        assert!(right(layout.card.unwrap()) < cutout.origin.x);
    }

    #[test]
    fn drag_rounds_a_corner_and_preserves_the_edge_at_the_corner() {
        let screen = rect(-1000.0, -700.0, 1000.0, 700.0);
        assert_eq!(
            project(screen, Point::new(0.0, 0.0), Edge::Right),
            (Edge::Right, 1.0)
        );
        assert_eq!(
            project(screen, Point::new(-400.0, 0.0), Edge::Right),
            (Edge::Top, 0.6)
        );
        assert_eq!(
            project(screen, Point::new(-1000.0, -350.0), Edge::Top),
            (Edge::Left, 0.5)
        );
        let layout = Layout::new(screen, None, Edge::Left, 1.0, None);
        assert_eq!(top(layout.capsule), 0.0);
    }
}
