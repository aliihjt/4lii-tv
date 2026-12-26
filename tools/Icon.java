import java.awt.*; import java.awt.image.*; import javax.imageio.*; import java.io.*;
// Draws a TV app icon: colored square with a short label. Usage: java tools/Icon.java <out.png> <size> <#rrggbb> <label>
public class Icon { public static void main(String[] a) throws Exception {
  int s = Integer.parseInt(a[1]); Color bg = Color.decode(a[2]); String t = a[3];
  BufferedImage im = new BufferedImage(s, s, BufferedImage.TYPE_INT_ARGB); Graphics2D g = im.createGraphics();
  g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
  g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
  g.setColor(bg); g.fillRoundRect(0, 0, s, s, s / 5, s / 5);
  g.setColor(Color.WHITE);
  int fs = (int) (s * (t.length() <= 1 ? 0.58 : t.length() == 2 ? 0.44 : 0.3));
  g.setFont(new Font("SansSerif", Font.BOLD, fs));
  FontMetrics m = g.getFontMetrics();
  g.drawString(t, (s - m.stringWidth(t)) / 2, (s - m.getHeight()) / 2 + m.getAscent());
  ImageIO.write(im, "png", new File(a[0])); } }
