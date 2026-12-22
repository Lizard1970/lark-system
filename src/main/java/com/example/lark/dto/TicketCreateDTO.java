package com.example.lark.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/**
 * 提交工单入参。
 *
 * 校验分两层，缺一不可：
 * - 这一层（@NotBlank/@Size）挡格式问题，由 @Valid 触发，报错信息直接给用户看；
 * - type/priority 的取值合法性在 Service 里对着 TicketDict 校验，
 *   因为"是不是合法枚举"用注解表达要写一长串正则，不如查字典清楚。
 */
@Data
public class TicketCreateDTO {

    @NotBlank(message = "请填写工单标题")
    @Size(max = 80, message = "标题最多 80 个字")
    private String title;

    @Size(max = 1000, message = "问题描述最多 1000 个字")
    private String description;

    @NotBlank(message = "请选择工单类型")
    private String type;

    @NotBlank(message = "请选择优先级")
    private String priority;
}
