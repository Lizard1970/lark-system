package com.example.lark.dto;

import com.alibaba.excel.annotation.ExcelProperty;
import com.alibaba.excel.annotation.write.style.ColumnWidth;
import com.example.lark.entity.User;
import lombok.Data;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Excel 导出模型（写出去的表格长什么样，就看这个类）
 * <p>
 * 注意：密码不导出。数据库里存的是 BCrypt 哈希，导出去既没用又泄露。
 */
@Data
@ColumnWidth(22) // 每一列默认宽度 22 字符
public class UserExportDTO {

    /** 时间格式化器，只读常量，避免每行都 new */
    private static final DateTimeFormatter TIME_FORMAT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    @ExcelProperty("用户ID")
    private Long id;

    @ExcelProperty("用户名")
    private String username;

    @ExcelProperty("年龄")
    private Integer age;

    @ExcelProperty("用户类型") // 0=管理员 1=普通用户 2=访客，见 UserType 枚举
    private Integer userType;

    // 用 String 而不是 LocalDateTime，避免 EasyExcel 找不到时间转换器报错
    @ExcelProperty("创建时间")
    private String createTime;

    @ExcelProperty("更新时间")
    private String updateTime;

    /**
     * 把数据库实体 User 转成 Excel 行模型
     * （EasyExcel 只认这个类的字段和注解，不认 User）
     */
    public static UserExportDTO from(User user) {
        UserExportDTO dto = new UserExportDTO();
        dto.setId(user.getId());
        dto.setUsername(user.getUsername());
        dto.setAge(user.getAge());
        dto.setUserType(user.getUserType());
        dto.setCreateTime(format(user.getCreateTime()));
        dto.setUpdateTime(format(user.getUpdateTime()));
        return dto;
    }

    private static String format(LocalDateTime time) {
        return time == null ? "" : time.format(TIME_FORMAT);
    }
}
