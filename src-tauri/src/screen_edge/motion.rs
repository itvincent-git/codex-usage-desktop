use std::f64::consts::TAU;

use super::geometry::{right, top, Edge, Point, Rect, FLARE};

pub(super) enum Segment {
    Line(Point),
    Curve {
        end: Point,
        first: Point,
        second: Point,
    },
}

pub(super) struct Surface {
    pub(super) start: Point,
    pub(super) segments: [Segment; 9],
}

impl Surface {
    pub(super) fn new(frame: Rect, edge: Edge, amount: f64) -> Self {
        let (length, depth) = if edge.vertical() {
            (frame.size.height, frame.size.width)
        } else {
            (frame.size.width, frame.size.height)
        };
        let from_edge = |along: f64, inward: f64| match edge {
            Edge::Left => Point::new(frame.origin.x + inward, frame.origin.y + along),
            Edge::Right => Point::new(right(frame) - inward, frame.origin.y + along),
            Edge::Top => Point::new(frame.origin.x + along, top(frame) - inward),
            Edge::Bottom => Point::new(frame.origin.x + along, frame.origin.y + inward),
        };
        let t = amount.min(1.0);
        let flare = (8.0 + (FLARE - 8.0) * t).min(length / 4.0);
        let shoulder = (9.0 + 5.0 * t).min(depth / 2.0);
        let radius = (8.0 + 6.0 * t)
            .min(depth - shoulder)
            .min(length / 2.0 - flare);
        let left = flare;
        let right = length - flare;
        let turn = depth - radius;
        let handle = radius * 0.552_285;
        let line = |along, inward| Segment::Line(from_edge(along, inward));
        let curve = |end: (f64, f64), first: (f64, f64), second: (f64, f64)| Segment::Curve {
            end: from_edge(end.0, end.1),
            first: from_edge(first.0, first.1),
            second: from_edge(second.0, second.1),
        };
        // The outline starts beyond the bezel so the surface meets it without a seam.
        Self {
            start: from_edge(0.0, -1.0),
            segments: [
                line(0.0, 0.0),
                curve(
                    (left, shoulder),
                    (flare * 0.64, 0.0),
                    (left, shoulder * 0.45),
                ),
                line(left, turn),
                curve(
                    (left + radius, depth),
                    (left, turn + handle),
                    (left + radius - handle, depth),
                ),
                line(right - radius, depth),
                curve(
                    (right, turn),
                    (right - radius + handle, depth),
                    (right, turn + handle),
                ),
                line(right, shoulder),
                curve(
                    (length, 0.0),
                    (right, shoulder * 0.45),
                    (length - flare * 0.64, 0.0),
                ),
                line(length, -1.0),
            ],
        }
    }
}

pub(super) fn accent_opacity(amount: f64) -> f64 {
    (1.0 - amount * 2.8).max(0.0)
}

pub(super) fn card_opacity(amount: f64) -> f64 {
    let fade = ((amount - 0.16) / 0.64).clamp(0.0, 1.0);
    fade * fade * (3.0 - 2.0 * fade)
}

#[derive(Default)]
pub(super) struct Spring {
    pub(super) position: f64,
    velocity: f64,
}

impl Spring {
    pub(super) fn at_rest(open: bool) -> Self {
        Self {
            position: if open { 1.0 } else { 0.0 },
            velocity: 0.0,
        }
    }

    pub(super) fn advance(&mut self, seconds: f64, opening: bool) -> bool {
        let (target, period, damping) = if opening {
            (1.0, 0.58, 0.72)
        } else {
            (0.0, 0.42, 0.80)
        };
        let angular = TAU / period;
        let decay = damping * angular;
        let swing = (angular * angular - decay * decay).sqrt();
        let offset = self.position - target;
        let (sin, cos) = (swing * seconds).sin_cos();
        let envelope = (-decay * seconds).exp();
        // Solve the damped spring from its current position and velocity so a
        // delayed frame or a reversed hover does not restart the movement.
        let wave = offset * cos + (self.velocity + decay * offset) / swing * sin;
        self.velocity = envelope
            * (self.velocity * cos
                - (decay * self.velocity + angular * angular * offset) / swing * sin);
        self.position = target + envelope * wave;
        let settled = (self.position - target).abs() < 0.002 && self.velocity.abs() < 0.035;
        if settled || (!opening && self.position <= 0.0) {
            *self = Self {
                position: target,
                velocity: 0.0,
            };
            true
        } else {
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Spring;

    #[test]
    fn retargeting_preserves_momentum() {
        let mut spring = Spring::default();
        assert!(!spring.advance(0.16, true));
        let position = spring.position;
        let velocity = spring.velocity;
        assert!(position > 0.0 && velocity > 0.0);

        assert!(!spring.advance(0.0, false));
        assert_eq!(spring.position, position);
        assert_eq!(spring.velocity, velocity);
        assert!(!spring.advance(0.001, false));
        assert!(spring.position > position);
        assert!(spring.advance(1.0, false));
        assert_eq!(spring.position, 0.0);
        assert_eq!(spring.velocity, 0.0);
    }
}
